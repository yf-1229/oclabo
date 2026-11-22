/** task_id が depends_on_task_id を待つ、依存関係の辺。 */
export type DependencyEdge = { taskId: string; dependsOnTaskId: string };

/**
 * `taskId` が `dependsOnTaskId` に依存すると循環するかを、既存の辺を
 * 深さ優先で辿って判定する。依存先から `taskId` に戻れるなら循環。
 */
export function createsCycle(
  edges: readonly DependencyEdge[],
  taskId: string,
  dependsOnTaskId: string,
): boolean {
  if (taskId === dependsOnTaskId) return true;

  const next = new Map<string, string[]>();
  for (const edge of edges) {
    const list = next.get(edge.taskId);
    if (list) list.push(edge.dependsOnTaskId);
    else next.set(edge.taskId, [edge.dependsOnTaskId]);
  }

  const seen = new Set<string>();
  const stack = [dependsOnTaskId];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) break;
    if (current === taskId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    const children = next.get(current);
    if (children) stack.push(...children);
  }
  return false;
}
