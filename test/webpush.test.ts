import { createDecipheriv, createECDH, createPublicKey, createVerify, hkdfSync } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  b64urlDecode,
  b64urlEncode,
  encryptPayload,
  vapidAuthorization,
} from "../src/worker/webpush";

/** RFC 8291 の鍵導出に従って node:crypto 側で複合し、暗号化結果を検証する。 */
function decrypt(
  body: Uint8Array,
  clientAuthSecret: Uint8Array,
  clientDh: ReturnType<typeof createECDH>,
  serverPublicKey: Uint8Array,
) {
  const salt = Buffer.from(body.slice(0, 16));
  const recordSize = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0);
  const keyIdLength = body[20];
  const sealed = body.slice(21 + keyIdLength);

  // hkdfSync(hash, ikm, salt, info, keylen)
  const shared = Buffer.from(clientDh.computeSecret(Buffer.from(serverPublicKey)));
  const ikm = Buffer.concat([shared, Buffer.from(clientAuthSecret)]);
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));

  const tag = sealed.slice(sealed.length - 16);
  const ciphertext = sealed.slice(0, sealed.length - 16);
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return { plaintext: Buffer.concat([decipher.update(ciphertext), decipher.final()]), recordSize };
}

describe("encryptPayload (RFC 8291 aes128gcm)", () => {
  test("ペイロードを暗号化して node:crypto で複合できる", async () => {
    const clientDh = createECDH("prime256v1");
    clientDh.generateKeys();
    const clientPublic = clientDh.getPublicKey();
    const authSecret = new Uint8Array(16);
    crypto.getRandomValues(authSecret);

    const serverKeys = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    );
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);

    const plaintext = new TextEncoder().encode("こんにちは、通知の本文");
    const { body, serverPublicKey } = await encryptPayload(
      b64urlEncode(new Uint8Array(clientPublic)),
      b64urlEncode(authSecret),
      plaintext,
      { salt, serverKeys },
    );

    const { plaintext: decrypted, recordSize } = decrypt(body, authSecret, clientDh, serverPublicKey);
    expect(recordSize).toBe(4096);
    // RFC 8188: 末尾に 0x02 の区切りが付く。
    expect(decrypted).toEqual(Buffer.concat([Buffer.from(plaintext), Buffer.from([0x02])]));
  });

  test("不正なクライアント鍵は拒否する", async () => {
    await expect(encryptPayload("AAAA", "AAAA", new Uint8Array(0))).rejects.toThrow("invalid_p256dh_key");
  });
});

describe("vapidAuthorization (RFC 8292 ES256)", () => {
  test("node:crypto で署名を検証できる", async () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const publicKey = b64urlEncode(new Uint8Array(ecdh.getPublicKey()));
    const privateKey = b64urlEncode(new Uint8Array(ecdh.getPrivateKey()));

    const now = Date.parse("2026-01-01T00:00:00Z");
    const authorization = await vapidAuthorization(
      { publicKey, privateKey, subject: "mailto:admin@example.com" },
      "https://fcm.googleapis.com",
      now,
    );

    expect(authorization.startsWith("vapid t=")).toBe(true);
    expect(authorization.endsWith(`, k=${publicKey}`)).toBe(true);
    const token = authorization.slice("vapid t=".length, authorization.indexOf(", k="));

    const [header, payload, signature] = token.split(".");
    expect(JSON.parse(Buffer.from(b64urlDecode(header)).toString())).toEqual({
      typ: "JWT",
      alg: "ES256",
    });
    const claims = JSON.parse(Buffer.from(b64urlDecode(payload)).toString());
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    expect(claims.sub).toBe("mailto:admin@example.com");
    expect(claims.exp).toBe(Math.floor(now / 1000) + 12 * 60 * 60);

    // JOSE (ES256) の署名は P-1363 (r||s) 形式。node:crypto は dsaEncoding で対応する。
    const verify = createVerify("SHA256");
    verify.update(`${header}.${payload}`);
    const sigRaw = Buffer.from(b64urlDecode(signature));
    expect(sigRaw).toHaveLength(64);
    const jwk = {
      kty: "EC" as const,
      crv: "P-256",
      x: b64urlEncode(new Uint8Array(ecdh.getPublicKey()).slice(1, 33)),
      y: b64urlEncode(new Uint8Array(ecdh.getPublicKey()).slice(33, 65)),
    };
    const key = createPublicKey({ key: jwk, format: "jwk" });
    expect(verify.verify({ key, dsaEncoding: "ieee-p1363" }, sigRaw)).toBe(true);
  });
});
