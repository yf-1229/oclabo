import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "./db/client";
import * as schema from "./db/schema";
import type { Bindings } from "./types";

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );
}

async function sendVerificationEmail(env: Bindings, name: string, to: string, url: string) {
  if (!env.RESEND_API_KEY) {
    console.log(JSON.stringify({ event: "verification_email_dev", to, url }));
    return;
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
        subject: "oclabo のメールアドレスを確認してください",
        html: [
          `<p>${escapeHtml(name)} 様</p>`,
          "<p>以下のリンクを開いてメールアドレスを確認してください。</p>",
          `<p><a href="${url}">メールアドレスを確認する</a></p>`,
          "<p>心当たりがない場合は、このメールを破棄してください。</p>",
        ].join(""),
      }),
    });

    if (!res.ok) {
      console.error(
        JSON.stringify({
          event: "verification_email_failed",
          status: res.status,
          body: await res.text(),
        }),
      );
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "verification_email_error", message: String(error) }));
  }
}

function build(env: Bindings) {
  const ownerEmail = env.OWNER_EMAIL?.trim().toLowerCase();
  const guestEmail = (env.GUEST_EMAIL ?? "guest@example.com").trim().toLowerCase();
  return betterAuth({
    appName: "oclabo",
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(env.DB), { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
    },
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
        "/send-verification-email": { window: 300, max: 5 },
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => {
        await sendVerificationEmail(env, user.name, user.email, url);
      },
    },
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "member", input: false },
        status: { type: "string", required: false, defaultValue: "pending", input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const email = user.email.trim().toLowerCase();
            if (email === guestEmail) {
              return {
                data: { ...user, role: "guest", status: "active", emailVerified: true },
              };
            }
            const isOwner = !!ownerEmail && email === ownerEmail;
            return {
              data: {
                ...user,
                role: isOwner ? "owner" : "member",
                status: isOwner ? "active" : "pending",
              },
            };
          },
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
 * Password-less guest sign-in. Provisions (once) a `guest@example.com` account with
 * role `guest` and a server-only random password, then signs in through better-auth
 * so the client gets a normal session cookie.
 */
export async function signInGuest(env: Bindings): Promise<Response> {
  const auth = getAuth(env);
  const email = (env.GUEST_EMAIL ?? "guest@example.com").trim().toLowerCase();
  const password = `${crypto.randomUUID()}${crypto.randomUUID()}`;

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

  const hashed = await ctx.password.hash(password);
  const credential = await ctx.internalAdapter.findCredentialAccount(found.user.id);
  if (credential) {
    await ctx.internalAdapter.updateAccount(credential.id, { password: hashed });
  } else {
    await ctx.internalAdapter.createAccount({
      userId: found.user.id,
      providerId: "credential",
      accountId: found.user.id,
      password: hashed,
    });
  }

  return auth.api.signInEmail({ body: { email, password }, asResponse: true });
}
