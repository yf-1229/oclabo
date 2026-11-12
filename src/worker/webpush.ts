/**
 * Web Push 送信の純粋関数群 (RFC 8291: aes128gcm 暗号化、RFC 8292: VAPID)。
 * nodejs 依存ライブラリを使わず WebCrypto のみで構成する (workerd 対応)。
 */

/** WebCrypto に渡せるバイト列。Workerd の BufferSource は ArrayBuffer 側に限る。 */
type Bytes = Uint8Array<ArrayBuffer>;

function alloc(length: number): Bytes {
  return new Uint8Array(new ArrayBuffer(length));
}

function fromBytes(source: Uint8Array): Bytes {
  const out = alloc(source.length);
  out.set(source);
  return out;
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = alloc(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function utf8(text: string): Bytes {
  return fromBytes(new TextEncoder().encode(text));
}

export function b64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(value: string): Bytes {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = alloc(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * RFC 8291 準拠の HKDF。WebCrypto の HKDF は deriveBits 1 回で
 * extract (PRK = HMAC-SHA256(salt, ikm)) と expand (info) を両方行う。
 */
async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", fromBytes(ikm), { name: "HKDF" }, false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: fromBytes(salt),
      info: fromBytes(info),
    },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

/**
 * RFC 8291/8188 の aes128gcm でペイロードを暗号化する。
 * serverKeys と salt はテスト注入用。未指定なら毎回新しい一時鍵を使う。
 */
export async function encryptPayload(
  p256dh: string,
  auth: string,
  plaintext: Uint8Array,
  options?: {
    salt?: Uint8Array;
    serverKeys?: CryptoKeyPair;
  },
): Promise<{ body: Bytes; serverPublicKey: Bytes }> {
  const clientRaw = b64urlDecode(p256dh);
  if (clientRaw.length !== 65 || clientRaw[0] !== 4) {
    throw new Error("invalid_p256dh_key");
  }
  const client = await crypto.subtle.importKey(
    "raw",
    clientRaw,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const salt = options?.salt ? fromBytes(options.salt) : fromBytes(crypto.getRandomValues(alloc(16)));
  const serverKeys =
    options?.serverKeys ??
    (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]));
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: client }, serverKeys.privateKey, 256),
  );

  // RFC 8291: IKM = shared || auth、AEAD 鍵と nonce は info 付き HKDF で導出する。
  const ikm = concat(shared, b64urlDecode(auth));
  const cek = await hkdf(ikm, salt, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt, utf8("Content-Encoding: nonce\0"), 12);

  // RFC 8188: レコードは padding 末尾に 0x02 区切りを付ける。
  const padded = concat(plaintext, new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, padded),
  );

  const recordSize = alloc(4);
  new DataView(recordSize.buffer).setUint32(0, 4096);
  const header = concat(salt, recordSize, new Uint8Array([0x00]));
  const serverPublicKey = new Uint8Array(
    await crypto.subtle.exportKey("raw", serverKeys.publicKey),
  );
  return { body: concat(header, sealed), serverPublicKey };
}

export type VapidKeys = {
  /** 無圧縮公開鍵 (65 バイト) の base64url。 */
  publicKey: string;
  /** 秘密鍵 (32 バイトスカラー) の base64url。 */
  privateKey: string;
  /** JWT の sub に入れる連絡先 (mailto:)。 */
  subject: string;
};

/** VAPID 秘密鍵を ES256 署名用の CryptoKey として読み込む。 */
async function importVapidPrivateKey(keys: VapidKeys): Promise<CryptoKey> {
  const d = b64urlDecode(keys.privateKey);
  if (d.length !== 32) throw new Error("invalid_vapid_private_key");
  const raw = b64urlDecode(keys.publicKey);
  if (raw.length !== 65 || raw[0] !== 4) throw new Error("invalid_vapid_public_key");
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: b64urlEncode(raw.slice(1, 33)),
    y: b64urlEncode(raw.slice(33, 65)),
    d: b64urlEncode(d),
  };
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
}

/** RFC 8292 の VAPID Authorization ヘッダー値 (ES256 JWT) を作る。 */
export async function vapidAuthorization(
  keys: VapidKeys,
  audience: string,
  now = Date.now(),
): Promise<string> {
  const header = b64urlEncode(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = b64urlEncode(
    utf8(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(now / 1000) + 12 * 60 * 60,
        sub: keys.subject,
      }),
    ),
  );
  const signingInput = `${header}.${payload}`;
  const key = await importVapidPrivateKey(keys);
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      utf8(signingInput),
    ),
  );
  // WebCrypto の ECDSA 署名は P-1363 (r||s) 形式で、そのまま JWT の ES256 になる。
  return `vapid t=${signingInput}.${b64urlEncode(signature)}, k=${keys.publicKey}`;
}
