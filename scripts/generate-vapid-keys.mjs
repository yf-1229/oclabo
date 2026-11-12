// VAPID 鍵ペアを生成して .dev.vars 用の出力を表示する。
// 使い方: npm run gen:vapid
import { createECDH } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const publicKey = ecdh.getPublicKey().toString("base64url");
const privateKey = ecdh.getPrivateKey().toString("base64url");

console.log("以下を .dev.vars (ローカル) と Cloudflare の環境変数 (本番) に設定してください:");
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
