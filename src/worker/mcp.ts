import type { Context } from "hono";
import { PRODUCT_NAME } from "../shared/brand";
import type { SessionUser } from "../shared/tasks";
import {
  attendanceInputSchema,
  eventInputSchema,
  eventPatchSchema,
  taskInputSchema,
  taskPatchSchema,
} from "./openapi";
import type { App } from "./types";
import {
  attendEventResponse,
  createEventResponse,
  listEventsResponse,
  updateEventResponse,
} from "./routes/events";
import {
  getTaskResponse,
  groupMembersResponse,
  meResponse,
} from "./routes/ext-reads";
import {
  createTaskResponse,
  listTasksResponse,
  updateTaskResponse,
} from "./routes/tasks";

/**
 * MCP (Model Context Protocol) サーバー。Claude のコネクタなどから使う。
 * Streamable HTTP のステートレス実装で、JSON-RPC 1 メッセージ = 1 POST。
 * 認証は /api/ext/* と同じ requireApiToken (Bearer トークン) がミドルウェアで済む。
 */

export const MCP_PROTOCOL_VERSION = "2025-06-18";
const KNOWN_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

export type JsonRpcId = string | number | null;

export type JsonRpcMessage = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: unknown;
};

export type McpResponse = { status: 200 | 400; body: Record<string, unknown> };

export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

const groupIdArg = {
  type: "string",
  description: "対象グループの ID。まず my_info で自分のグループ一覧を確認する。",
};
const idArg = { type: "string", description: "対象の ID。" };

/** パラメータ用スキーマに groupId / id を足す。required は既存の必須項目に追記する。 */
function withArg(
  schema: Record<string, unknown>,
  arg: Record<string, unknown>,
  name: string,
  required: boolean,
): Record<string, unknown> {
  const properties = {
    ...((schema.properties as Record<string, unknown>) ?? {}),
    [name]: arg,
  };
  const base = Array.isArray(schema.required) ? (schema.required as string[]) : [];
  return {
    ...schema,
    properties,
    required: required ? [...base, name] : base,
  };
}

function createArgs(): Record<string, unknown> {
  return withArg(taskInputSchema, groupIdArg, "groupId", true);
}

export const MCP_TOOLS: ToolDefinition[] = [
  {
    name: "my_info",
    description: "自分の情報と、アクセスできるグループの一覧を取得する。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_group_members",
    description: "グループのメンバー一覧 (ID と名前) を取得する。担当者を指定する前に必ず確認する。",
    inputSchema: withArg(
      { type: "object", properties: {}, additionalProperties: false },
      groupIdArg,
      "groupId",
      true,
    ),
  },
  {
    name: "list_tasks",
    description: "グループのタスク一覧を取得する。",
    inputSchema: withArg(
      { type: "object", properties: {}, additionalProperties: false },
      groupIdArg,
      "groupId",
      true,
    ),
  },
  {
    name: "create_task",
    description: "グループにタスクを作成する。",
    inputSchema: createArgs(),
  },
  {
    name: "get_task",
    description: "タスクを 1 件取得する。",
    inputSchema: withArg(
      { type: "object", properties: {}, additionalProperties: false },
      idArg,
      "id",
      true,
    ),
  },
  {
    name: "update_task",
    description: "タスクを更新する。更新する項目だけを引数に入れること。",
    inputSchema: withArg(taskPatchSchema, idArg, "id", true),
  },
  {
    name: "list_events",
    description: "グループのイベントと出欠の一覧を取得する。",
    inputSchema: withArg(
      { type: "object", properties: {}, additionalProperties: false },
      groupIdArg,
      "groupId",
      true,
    ),
  },
  {
    name: "create_event",
    description: "グループにイベントを作成する。",
    inputSchema: withArg(eventInputSchema, groupIdArg, "groupId", true),
  },
  {
    name: "update_event",
    description: "イベントを更新する。更新する項目だけを引数に入れること。",
    inputSchema: withArg(eventPatchSchema, idArg, "id", true),
  },
  {
    name: "set_my_attendance",
    description: "イベントへの自分の出欠 (出席 yes / 欠席 no / 未定 maybe) を登録する。",
    inputSchema: withArg(attendanceInputSchema, idArg, "id", true),
  },
];

/** id 以外の引数をリクエストボディとして返す。 */
function argsWithoutId(args: Record<string, unknown>): Record<string, unknown> {
  const { id: _id, ...rest } = args;
  void _id;
  return rest;
}

async function dispatchTool(
  c: Context<App>,
  current: SessionUser,
  name: string,
  args: Record<string, unknown>,
): Promise<Response> {
  const groupId = typeof args.groupId === "string" ? args.groupId : null;
  switch (name) {
    case "my_info":
      return meResponse(c, current);
    case "list_group_members":
      return groupMembersResponse(c, current, typeof args.groupId === "string" ? args.groupId : "");
    case "list_tasks":
      return listTasksResponse(c, current, groupId);
    case "create_task":
      return createTaskResponse(c, current, args);
    case "get_task":
      return getTaskResponse(c, current, typeof args.id === "string" ? args.id : "");
    case "update_task":
      return updateTaskResponse(c, current, typeof args.id === "string" ? args.id : "", argsWithoutId(args));
    case "list_events":
      return listEventsResponse(c, current, groupId);
    case "create_event":
      return createEventResponse(c, current, args);
    case "update_event":
      return updateEventResponse(c, current, typeof args.id === "string" ? args.id : "", argsWithoutId(args));
    case "set_my_attendance":
      return attendEventResponse(c, current, typeof args.id === "string" ? args.id : "", argsWithoutId(args));
    default:
      throw new Error("unknown_tool");
  }
}

function jsonRpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id, result } as const;
}

function jsonRpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } } as const;
}

export function isNotification(message: JsonRpcMessage): boolean {
  return message.id === undefined || message.id === null;
}

/**
 * 1 つの JSON-RPC メッセージを処理する。通知 (id なし) なら null を返し、
 * 呼び出し側は 202 Accepted を返す。
 */
export async function handleMcpMessage(
  c: Context<App>,
  current: SessionUser,
  message: unknown,
): Promise<McpResponse | null> {
  if (message === null || typeof message !== "object" || Array.isArray(message)) {
    return {
      status: 400,
      body: jsonRpcError(null, -32600, "invalid_request"),
    };
  }
  const request = message as JsonRpcMessage;
  const id = request.id ?? null;

  // 通知 (id 無し) は受理するだけで応答しない。
  if (isNotification(request)) return null;

  switch (request.method) {
    case "initialize": {
      const params = (request.params ?? {}) as { protocolVersion?: unknown };
      const requested =
        typeof params.protocolVersion === "string" &&
        KNOWN_PROTOCOL_VERSIONS.includes(params.protocolVersion)
          ? params.protocolVersion
          : MCP_PROTOCOL_VERSION;
      return {
        status: 200,
        body: jsonRpcResult(id, {
          protocolVersion: requested,
          capabilities: { tools: {} },
          serverInfo: { name: PRODUCT_NAME, version: "1.0.0" },
        }),
      };
    }
    case "ping":
      return { status: 200, body: jsonRpcResult(id, {}) };
    case "tools/list":
      return { status: 200, body: jsonRpcResult(id, { tools: MCP_TOOLS }) };
    case "tools/call": {
      const params = (request.params ?? {}) as { name?: unknown; arguments?: unknown };
      const name = typeof params.name === "string" ? params.name : "";
      const args =
        params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const result = await dispatchTool(c, current, name, args);
        const data = (await result.json().catch(() => ({ error: "internal" }))) as unknown;
        return {
          status: 200,
          body: jsonRpcResult(id, {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            isError: !result.ok,
          }),
        };
      } catch (error) {
        if (error instanceof Error && error.message === "unknown_tool") {
          return { status: 200, body: jsonRpcError(id, -32602, "unknown_tool") };
        }
        throw error;
      }
    }
    default:
      return { status: 200, body: jsonRpcError(id, -32601, "method_not_found") };
  }
}
