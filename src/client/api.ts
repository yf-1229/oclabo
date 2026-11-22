import { beginBusy } from "./busy";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly issues: Array<{ path: Array<string | number>; message: string }> = [],
    message?: string,
  ) {
    super(message ?? code);
  }
}

// 直近の GET レスポンスを URL 単位で保持する (stale-while-revalidate)。
// mutation が成功したら全件破棄する。上限を超えたら古いエントリごと空にする。
const responseCache = new Map<string, unknown>();
const CACHE_LIMIT = 60;

/** 直前の GET レスポンスがあれば返す。即座に仮表示してから api() で取り直す用途。 */
export function cacheGet<T>(path: string): T | undefined {
  return responseCache.get(path) as T | undefined;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (typeof init?.body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const method = (init?.method ?? "GET").toUpperCase();
  const read = method === "GET" && init?.body === undefined;

  const end = beginBusy();
  try {
    const res = await fetch(`/api${path}`, { ...init, headers });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        issues?: Array<{ path: Array<string | number>; message: string }>;
        message?: string;
      } | null;
      throw new ApiError(
        res.status,
        body?.error ?? "request_failed",
        body?.issues ?? [],
        typeof body?.message === "string" ? body.message : undefined,
      );
    }

    if (res.status === 204) {
      if (method !== "GET") responseCache.clear();
      return undefined as T;
    }

    const json = (await res.json()) as T;
    if (read) {
      if (responseCache.size >= CACHE_LIMIT) responseCache.clear();
      responseCache.set(path, json);
    } else {
      responseCache.clear();
    }
    return json;
  } finally {
    end();
  }
}

/** 保持している GET レスポンスをすべて捨てる (ログアウト時など)。 */
export function clearCache() {
  responseCache.clear();
}
