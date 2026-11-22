import {
  Alert,
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import {
  CONFIGURABLE_PERMISSION_KEYS,
  LEVELS,
  LEVEL_LABELS,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  type PermissionKey,
  type PermissionLevel,
} from "../shared/permissions";
import { api, cacheGet } from "./api";

type Role = {
  id: string;
  name: string;
  permissions: PermissionKey[];
  position: number;
  isAdmin: boolean;
  memberCount: number;
};

type OrgMe = { org: { id: string; name: string } | null };

/** 組織の役職 CRUD。Admin / owner が組織設定から開く。 */
export function OrgRolesPanel() {
  const [orgId, setOrgId] = useState<string | null | undefined>(undefined);
  const [roles, setRoles] = useState<Role[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Role | "new" | null>(null);

  const load = useCallback(async () => {
    try {
      const me = cacheGet<OrgMe>("/orgs/me") ?? (await api<OrgMe>("/orgs/me"));
      setOrgId(me.org?.id ?? null);
      if (!me.org) {
        setRoles([]);
        return;
      }
      const data = await api<{ roles: Role[] }>(`/orgs/${me.org.id}/roles`);
      setRoles(data.roles);
      setError(null);
    } catch {
      setError("役職を取得できませんでした");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(role: Role) {
    if (orgId === null || orgId === undefined) return;
    try {
      await api(`/orgs/${orgId}/roles/${role.id}`, { method: "DELETE" });
      await load();
    } catch {
      setError("使用中の役職は削除できません。");
    }
  }

  return (
    <Box>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {orgId === null && (
        <Alert severity="info">組織に参加していないため、役職を管理できません。</Alert>
      )}

      <Stack spacing={1}>
        {roles.map((role) => (
          <Box
            key={role.id}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 2,
              flexWrap: "wrap",
              p: 1.5,
              border: "1px solid",
              borderRadius: 1,
              borderColor: "divider",
            }}
          >
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{role.name}</Typography>
                {role.isAdmin && <Chip size="small" label="全権限" />}
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {role.isAdmin
                  ? "組織管理を含むすべての操作"
                  : `${role.permissions.length} 項目・${role.memberCount} 人が使用中`}
              </Typography>
            </Box>
            {!role.isAdmin && (
              <>
                <Button size="small" onClick={() => setEditing(role)}>
                  編集
                </Button>
                <Button
                  size="small"
                  onClick={() => void remove(role)}
                  disabled={role.memberCount > 0}
                  sx={{ color: "text.secondary" }}
                >
                  削除
                </Button>
              </>
            )}
          </Box>
        ))}
        {roles.length === 0 && orgId !== null && (
          <Typography variant="body2" color="text.secondary">
            役職がありません。
          </Typography>
        )}
      </Stack>

      {orgId && (
        <Button variant="outlined" sx={{ mt: 2 }} onClick={() => setEditing("new")}>
          役職を作成
        </Button>
      )}

      {editing && orgId && (
        <RoleDialog
          orgId={orgId}
          role={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
    </Box>
  );
}

function RoleDialog({
  orgId,
  role,
  onClose,
  onSaved,
}: {
  orgId: string;
  role: Role | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(role?.name ?? "");
  const [selected, setSelected] = useState<Set<PermissionKey>>(
    new Set(role?.permissions ?? []),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(key: PermissionKey, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    const body = JSON.stringify({
      name: name.trim(),
      permissions: CONFIGURABLE_PERMISSION_KEYS.filter((key) => selected.has(key)),
    });
    try {
      if (role) {
        await api(`/orgs/${orgId}/roles/${role.id}`, { method: "PUT", body });
      } else {
        await api(`/orgs/${orgId}/roles`, { method: "POST", body });
      }
      await onSaved();
    } catch {
      setError("保存できませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{role ? "役職を編集" : "役職を作成"}</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <TextField
          label="役職名"
          value={name}
          onChange={(event) => setName(event.target.value)}
          size="small"
          fullWidth
          slotProps={{ htmlInput: { maxLength: 40 } }}
          sx={{ mb: 2 }}
        />
        <Box sx={{ maxHeight: 360, overflow: "auto", pr: 1 }}>
          {PERMISSION_GROUPS.map((group) => {
            const keys = group.keys.filter((key) => CONFIGURABLE_PERMISSION_KEYS.includes(key));
            if (keys.length === 0) return null;
            return (
              <Box key={group.label} sx={{ mb: 1.5 }}>
                <Typography variant="caption" sx={{ fontWeight: 600, color: "text.secondary" }}>
                  {group.label}
                </Typography>
                {keys.map((key) => (
                  <Box key={key} sx={{ display: "flex", alignItems: "center" }}>
                    <Checkbox
                      size="small"
                      checked={selected.has(key)}
                      onChange={(event) => toggle(key, event.target.checked)}
                      slotProps={{ input: { "aria-label": PERMISSION_LABELS[key] } }}
                    />
                    <Typography variant="body2">{PERMISSION_LABELS[key]}</Typography>
                  </Box>
                ))}
              </Box>
            );
          })}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>キャンセル</Button>
        <Button variant="contained" onClick={() => void save()} disabled={busy || !name.trim()}>
          保存
        </Button>
      </DialogActions>
    </Dialog>
  );
}

type GroupPermissionMember = {
  userId: string;
  name: string;
  email: string;
  roleName: string | null;
  isAdmin: boolean;
  level: PermissionLevel;
  editable: boolean;
};

/** グループ内メンバーの権限段階。owner / Admin が開く。 */
export function GroupPermissionsPanel({ groupId }: { groupId: string }) {
  const [members, setMembers] = useState<GroupPermissionMember[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setMembers([]);
    try {
      const data = await api<{ members: GroupPermissionMember[] }>(`/groups/${groupId}/permissions`);
      setMembers(data.members);
      setError(null);
    } catch {
      setError("権限を取得できませんでした");
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeLevel(userId: string, level: PermissionLevel) {
    setBusyId(userId);
    setError(null);
    try {
      await api(`/groups/${groupId}/members/${userId}/level`, {
        method: "PUT",
        body: JSON.stringify({ level }),
      });
      await load();
    } catch {
      setError("変更できませんでした");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Box sx={{ maxWidth: 720 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={1}>
        {members.map((member) => (
          <Box
            key={member.userId}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 2,
              p: 1.5,
              border: "1px solid",
              borderRadius: 1,
              borderColor: "divider",
            }}
          >
            <Avatar sx={{ width: 32, height: 32, fontSize: 14, bgcolor: "action.hover", color: "primary.main" }}>
              {member.name.slice(0, 1).toUpperCase()}
            </Avatar>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{member.name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {member.email}
              </Typography>
            </Box>
            <Chip size="small" variant="outlined" label={member.roleName ?? "未割当"} />
            {member.editable ? (
              <TextField
                select
                size="small"
                value={member.level}
                disabled={busyId === member.userId}
                onChange={(event) => void changeLevel(member.userId, event.target.value as PermissionLevel)}
                sx={{ width: 120 }}
                slotProps={{ select: { inputProps: { "aria-label": `${member.name} の権限` } } }}
              >
                {LEVELS.map((level) => (
                  <MenuItem key={level} value={level}>
                    {LEVEL_LABELS[level]}
                  </MenuItem>
                ))}
              </TextField>
            ) : (
              <Chip size="small" label={LEVEL_LABELS[member.level]} sx={{ width: 120 }} />
            )}
          </Box>
        ))}
        {members.length === 0 && (
          <Chip label="メンバーがいません" variant="outlined" sx={{ alignSelf: "flex-start" }} />
        )}
      </Stack>

      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
        役職で許可されていない操作は、管理可でも使えません。
      </Typography>
    </Box>
  );
}
