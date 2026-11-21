import { extractInviteCode } from "../shared/orgs";

/**
 * 招待リンクを開いてからログインするまでの間、コードを画面遷移越しに覚えておく。
 * ログイン / 新規登録でページが切り替わっても、オンボーディングで入力を省けるようにする。
 */
const KEY = "oclabo.pendingInvite";

export function rememberInvite(code: string): void {
  const normalized = extractInviteCode(code);
  try {
    if (normalized) window.sessionStorage.setItem(KEY, normalized);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // プライベートモードなどで sessionStorage が使えない場合は諦める (コードは URL に残る)。
  }
}

/** 覚えてあるコード。消さない (再読み込みで参加画面に戻れるように)。 */
export function peekInvite(): string | null {
  try {
    return extractInviteCode(window.sessionStorage.getItem(KEY) ?? "");
  } catch {
    return null;
  }
}

export function clearInvite(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // 何もしない
  }
}
