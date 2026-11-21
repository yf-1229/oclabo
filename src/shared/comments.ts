/** コメント・メンション・リアクションの共有定義。Worker とクライアントの両方から参照する。 */

export const COMMENT_TARGET_TYPES = ["task", "decision", "minute", "attachment"] as const;
export type CommentTargetType = (typeof COMMENT_TARGET_TYPES)[number];

export const COMMENT_TARGET_LABELS: Record<CommentTargetType, string> = {
  task: "タスク",
  decision: "決定事項",
  minute: "議事録",
  attachment: "ファイル",
};

/** リアクションに使える絵文字。DB にはこの中の1文字だけを保存する。 */
export const REACTION_EMOJIS = ["👍", "❤️", "🎉", "👀", "🙏", "✅"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export type CommentAuthor = {
  id: string;
  name: string;
  image: string | null;
};

export type CommentReaction = {
  emoji: string;
  count: number;
  mine: boolean;
};

export type Comment = {
  id: string;
  targetType: CommentTargetType;
  targetId: string;
  groupId: string | null;
  body: string;
  /** サーバーが本文の `@表示名` から解決したユーザー ID。 */
  mentions: string[];
  author: CommentAuthor | null;
  reactions: CommentReaction[];
  /** 自分のコメント、または comment.delete を持つ場合 true。 */
  canDelete: boolean;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MentionCandidate = { id: string; name: string };

/**
 * 本文中の `@表示名` をグループメンバーに解決する。
 * 長い名前から照合し、英数字が直接続く場合は別の名前 (例: @tanaka2) とみなして除外する。
 */
export function mentionIds(body: string, members: MentionCandidate[]): string[] {
  const found = new Set<string>();
  const sorted = members
    .filter((member) => member.name.trim().length > 0)
    .sort((a, b) => b.name.length - a.name.length);

  for (const member of sorted) {
    const token = `@${member.name}`;
    let index = body.indexOf(token);
    while (index >= 0) {
      const before = body[index - 1] ?? " ";
      const after = body[index + token.length] ?? " ";
      if (!/[A-Za-z0-9_]/.test(before) && !/[A-Za-z0-9_]/.test(after)) {
        found.add(member.id);
      }
      index = body.indexOf(token, index + token.length);
    }
  }
  return [...found];
}

/** リアクション行を絵文字ごとに集計する。0 件の絵文字は返さない。 */
export function summarizeReactions(
  rows: Array<{ emoji: string; userId: string }>,
  viewerId: string,
): CommentReaction[] {
  const result: CommentReaction[] = [];
  for (const emoji of REACTION_EMOJIS) {
    const matching = rows.filter((row) => row.emoji === emoji);
    if (matching.length === 0) continue;
    result.push({
      emoji,
      count: matching.length,
      mine: matching.some((row) => row.userId === viewerId),
    });
  }
  return result;
}

/** 通知や検索結果に載せる短い本文。 */
export function commentPreview(body: string, max = 80): string {
  const normalized = body.replace(/\s+/g, " ").trim();
  return normalized.length <= max ? normalized : `${normalized.slice(0, max - 1)}…`;
}

/** コメント対象へのディープリンク。GroupView がクエリを解釈する。 */
export function commentTargetUrl(
  targetType: CommentTargetType,
  targetId: string,
  groupId: string | null,
): string {
  const base = groupId ? `/groups/${encodeURIComponent(groupId)}` : "/home";
  switch (targetType) {
    case "task":
      return groupId
        ? `${base}?task=${encodeURIComponent(targetId)}`
        : `/home?task=${encodeURIComponent(targetId)}`;
    case "decision":
      return `${base}?tab=decisions`;
    case "minute":
      return `${base}?tab=logs`;
    case "attachment":
      return `${base}?file=${encodeURIComponent(targetId)}`;
  }
}
