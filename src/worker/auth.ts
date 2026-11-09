import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { getDb } from "./db/client";
import * as schema from "./db/schema";
import { initialUserFields } from "./registration";
import type { Bindings } from "./types";

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );
}

/** ログイン用ワンタイムコード (OTP) を送る。RESEND_API_KEY が無いときは dev ログに出す。 */
async function sendOtpEmail(env: Bindings, to: string, code: string) {
  if (!env.RESEND_API_KEY) {
    console.log(JSON.stringify({ event: "verification_otp_dev", to, code }));
    return;
  }
  if (!env.EMAIL_FROM) {
    // 未設定時は Resend の既定ドメインになる。本人のメールアドレスにしか届かず、
    // 本番運用ではまず失敗するため、誤設定をログで目立たせる。
    console.error(JSON.stringify({ event: "otp_email_from_missing" }));
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM ?? "oclabo <onboarding@resend.dev>",
        to,
        subject: "oclabo ログインコード",
        html: [
          "<p>ログイン用の確認コードは以下の通りです。5分以内に入力してください。</p>",
          `<p style="font-size: 28px; font-weight: 700; letter-spacing: 0.2em;">${escapeHtml(code)}</p>`,
          "<p>心当たりがない場合は、このメールを破棄してください。</p>",
        ].join(""),
      }),
    });

    if (!res.ok) {
      console.error(JSON.stringify({
        event: "otp_email_failed",
        status: res.status,
        body: await res.text(),
      }));
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "otp_email_error", message: String(error) }));
  }
  // 送信に失敗したことを握り潰さない。クライアントにはエラーが返り、
  // ログには otp_email_failed / otp_email_error が残る。
  throw new Error("otp_email_send_failed");
}

function build(env: Bindings) {
  const ownerEmail = env.OWNER_EMAIL?.trim().toLowerCase();
  const guestEmail = (env.GUEST_EMAIL ?? "guest@example.com").trim().toLowerCase();
  return betterAuth({
    appName: "oclabo",
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    trustedOrigins: [
      env.BETTER_AUTH_URL,
      "https://oclabo.branchead.com",
      "https://oclabo.branchead.workers.dev",
    ].filter(Boolean),
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(env.DB), { provider: "sqlite", schema }),
    // メール認証は OTP (ワンタイムコード) のみ。パスワードは廃止。
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 300,
        storeOTP: "hashed",
        // 誤照合 3 回で OTP を無効化する (better-auth 既定値を明示)。
        allowedAttempts: 3,
        sendVerificationOTP: async ({ email, otp }) => {
          await sendOtpEmail(env, email, otp);
        },
      }),
    ],
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
              disableDefaultScope: true,
              scope: ["openid", "email"],
              mapProfileToUser: (profile) => ({ name: profile.email.split("@")[0] }),
            },
          }
        : undefined,
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 120,
      customRules: {
        "/sign-in/social": { window: 60, max: 10 },
        "/email-otp/send-verification-otp": { window: 300, max: 5 },
        // OTP 照合の総当たり。allowedAttempts=3 が主防御だが、IP 単位でも絞る。
        "/sign-in/email-otp": { window: 300, max: 10 },
      },
    },
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "member", input: false },
        status: { type: "string", required: false, defaultValue: "pending", input: false },
        aiEnabled: { type: "boolean", required: false, defaultValue: true, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              // 名前はメールのローカル部 (OTP ログインでは name が空で来る場合がある)
              name: user.name || user.email.split("@")[0] || user.email,
              ...initialUserFields(user.email, ownerEmail, guestEmail),
            },
          }),
        },
      },
    },
  });
}

type Auth = ReturnType<typeof build>;

// env はアイソレートごとに固定なので、D1 バインディングをキーに使い回す。
const cache = new WeakMap<D1Database, Auth>();

export function getAuth(env: Bindings): Auth {
  const cached = cache.get(env.DB);
  if (cached) return cached;
  const auth = build(env);
  cache.set(env.DB, auth);
  return auth;
}

/**
 * Password-less guest sign-in. Provisions (once) a `guest@example.com` account
 * with role `guest`, then signs in through the email-otp plugin with a
 * server-side OTP so the client gets a normal session cookie.
 */
export async function signInGuest(env: Bindings): Promise<Response> {
  const auth = getAuth(env);
  const email = (env.GUEST_EMAIL ?? "guest@example.com").trim().toLowerCase();

  const ctx = await auth.$context;
  let found = await ctx.internalAdapter.findUserByEmail(email);
  if (!found) {
    await ctx.internalAdapter.createUser(
      {
        email,
        name: "guest",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      { method: "anonymous" },
    );
    found = await ctx.internalAdapter.findUserByEmail(email);
  }
  if (!found) throw new Error("guest_user_create_failed");

  const otp = await auth.api.createVerificationOTP({ body: { email, type: "sign-in" } });
  return auth.api.signInEmailOTP({ body: { email, otp }, asResponse: true });
}
