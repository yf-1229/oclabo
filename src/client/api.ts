import { beginBusy } from "./busy";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly issues: Array<{ path: Array<string | number>; message: string }> = [],
  ) {
    super(code);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (typeof init?.body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const end = beginBusy();
  try {
    const res = await fetch(`/api${path}`, { ...init, headers });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        issues?: Array<{ path: Array<string | number>; message: string }>;
      } | null;
      throw new ApiError(res.status, body?.error ?? "request_failed", body?.issues ?? []);
    }

    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  } finally {
    end();
  }
}
