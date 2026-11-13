import type { App } from "./types";

/** vars の機能フラグ。"true" / "1" のとき有効。未設定は無効。 */
function enabled(value: string | undefined): boolean {
  return value === "true" || value === "1";
}

/** 外部 LLM 操作 API (ChatGPT / Claude 連携) が有効か。 */
export function llmExtEnabled(env: App["Bindings"]): boolean {
  return enabled(env.LLM_EXT_ENABLED);
}

/** Tally 連携が有効か。 */
export function tallyEnabled(env: App["Bindings"]): boolean {
  return enabled(env.TALLY_ENABLED);
}
