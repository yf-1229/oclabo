/** サインアップファネルの 4 段階。記録も集計もこの順序が正。 */
export const FUNNEL_STAGES = [
  "site_visit",
  "signup_requested",
  "user_approved",
  "first_use",
] as const;

export type FunnelStage = (typeof FUNNEL_STAGES)[number];

export type FunnelWeek = {
  /** 週の開始日 (JST 月曜, YYYY-MM-DD)。 */
  week: string;
  counts: Record<FunnelStage, number>;
  /** 前段階からの転換率 (0-1)。前段階が 0 なら null。 */
  conversion: {
    signup: number | null;
    approved: number | null;
    firstUse: number | null;
  };
};

export function emptyFunnelCounts(): Record<FunnelStage, number> {
  return { site_visit: 0, signup_requested: 0, user_approved: 0, first_use: 0 };
}
