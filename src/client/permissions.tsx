import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { PermissionKey, PermissionLevel } from "../shared/permissions";
import { api } from "./api";

type PermissionsState = {
  permissions: Set<PermissionKey>;
  can: (key: PermissionKey) => boolean;
  canManageGroup: boolean;
  level: PermissionLevel | null;
  loading: boolean;
};

const EMPTY: PermissionsState = {
  permissions: new Set(),
  can: () => false,
  canManageGroup: false,
  level: null,
  loading: true,
};

const PermissionsContext = createContext<PermissionsState>(EMPTY);

type Response = {
  permissions: PermissionKey[];
  canManageGroup: boolean;
  level: PermissionLevel | null;
};

/** 現在のユーザーの実効権限。groupId を渡すとそのグループ内の権限になる。 */
export function PermissionsProvider({
  groupId,
  version,
  children,
}: {
  groupId: string | null;
  version: number;
  children: ReactNode;
}) {
  const [state, setState] = useState<Omit<PermissionsState, "can">>({
    permissions: new Set(),
    canManageGroup: false,
    level: null,
    loading: true,
  });

  // グループ切り替え時に前のグループの権限で操作できてしまうのを防ぐ。
  useEffect(() => {
    setState({ permissions: new Set(), canManageGroup: false, level: null, loading: true });
  }, [groupId]);

  useEffect(() => {
    let cancelled = false;
    setState((current) => ({ ...current, loading: true }));
    api<Response>(`/permissions${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ""}`)
      .then((data) => {
        if (cancelled) return;
        setState({
          permissions: new Set(data.permissions),
          canManageGroup: data.canManageGroup,
          level: data.level,
          loading: false,
        });
      })
      .catch(() => {
        // 取得に失敗しても画面は出す。権限は無いものとして扱う。
        if (cancelled) return;
        setState({ permissions: new Set(), canManageGroup: false, level: null, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, version]);

  const can = useCallback((key: PermissionKey) => state.permissions.has(key), [state.permissions]);

  return (
    <PermissionsContext.Provider value={{ ...state, can }}>{children}</PermissionsContext.Provider>
  );
}

export function usePermissions(): PermissionsState {
  return useContext(PermissionsContext);
}
