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
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import { useCallback, useEffect, useState } from "react";
import type { MyOrg, OrganizationRole } from "../shared/orgs";
import {
  CONFIGURABLE_PERMISSION_KEYS,
  LEVELS,
  LEVEL_LABELS,
  ORG_PERMISSION_KEYS,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  type PermissionKey,
  type PermissionLevel,
} from "../shared/permissions";
import { api } from "./api";

/** 組織の役職 (Admin が自由に作る) と権限の編集。 */
export function OrgRolesPanel({ org }: { org: MyOrg | null }) {
  const [roles, setRoles] = useState<OrganizationRole[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<OrganizationRole | "new" | null>(null);

  const orgId = org?.org.id ?? null;

  const load = useCallback(async () => {
    if (!orgId) {
      setRoles([]);
      setLoading(false);
      return;
    }
    try {
      const data = await api<{ roles: OrganizationRole[] }>(`/orgs/${orgId}/roles`);
      setRoles(data.roles);
      setError(null);
    } catch {
      setError("役職を取得できませんでした");
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(role: OrganizationRole) {
    setError(null);
    setNotice(null);
    try {
      await api(`/orgs/${orgId}/roles/${role.id}`, { method: "DELETE" });
      await load();
    } catch {
      setError("役職を削除できませんでした。使用中の役職は削除できません。");
    }
  }

  if (!orgId) {
    return (
      <Typography variant="body2" color="text.secondary">
        組織に所属していないため、役職は編集できません。
      </Typography>
    );
  }

  return (
    <Box>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      <Stack spacing={1} sx={{ mb: 2 }}>
        {loading && <Typography variant="body2" color="text.secondary">読み込み中...</Typography>}
        {!loading &&
          roles.map((role) => (
            <Box
              key={role.id}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                p: 1.5,
                border: "1px solid",
                borderColor: "divider",
                flexWrap: "wrap",
              }}
            >
              <Typography sx={{ fontSize: 14, fontWeight: 600, minWidth: 96 }}>
                {role.name}
              </Typography>
              <Chip
                size="small"
                variant="outlined"
                label={role.isAdmin ? "全権限 + 組織管理" : `${role.permissions.length} 権限`}
              />
              <Box sx={{ flexGrow: 1 }} />
              {!role.isAdmin && (
                <>
                  <Button size="small" onClick={() => setEditing(role)}>
                    編集
                  </Button>
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteOutlineIcon />}
                    onClick={() => void remove(role)}
                  >
                    削除
                  </Button>
                </>
              )}
              {role.isAdmin && (
                <Typography variant="caption" color="text.secondary">
                  削除・変更できません
                </Typography>
              )}
            </Box>
          ))}
      </Stack>

      <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setEditing("new")}>
        役職を追加
      </Button>

      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
        組織管理 ({ORG_PERMISSION_KEYS.map((key) => PERMISSION_LABELS[key]).join("・")}) は Admin
        役職だけが持ちます。グループ段階 (閲覧のみ / 編集可 / 管理可) と掛け合わせて実効権限になります。
      </Typography>

      {editing && (
        <RoleDialog
          orgId={orgId}
          role={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null);
            setNotice(message);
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
  role: OrganizationRole | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [name, setName] = useState(role?.name ?? "");
  const [selected, setSelected] = useState<Set<PermissionKey>>(new Set(role?.permissions ?? []));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    try {
      const body = JSON.stringify({
        name: name.trim(),
        permissions: CONFIGURABLE_PERMISSION_KEYS.filter((key) => selected.has(key)),
      });
      if (role) {
        await api(`/orgs/${orgId}/roles/${role.id}`, { method: "PUT", body });
      } else {
        await api(`/orgs/${orgId}/roles`, { method: "POST", body });
      }
      await onSaved(role ? "役職を更新しました" : "役職を作成しました");
    } catch {
      setError("保存できませんでした。同じ名前の役職がないか確認してください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 600 }}>{role ? "役職を編集" : "役職を追加"}</DialogTitle>
      <DialogContent dividers>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <TextField
          label="役職名"
          value={name}
          onChange={(event) => setName(event.target.value)}
          fullWidth
          size="small"
          disabled={busy}
          autoFocus
          slotProps={{ htmlInput: { maxLength: 30 } }}
          sx={{ mb: 2 }}
        />
        <Stack spacing={1.5}>
          {PERMISSION_GROUPS.map((group) => {
            const keys = group.keys.filter((key) => CONFIGURABLE_PERMISSION_KEYS.includes(key));
            if (keys.length === 0) return null;
            return (
              <Box key={group.label}>
                <Typography variant="subtitle2" sx={{ mb: 0.5, color: "text.secondary" }}>
                  {group.label}
                </Typography>
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" }}>
                  {keys.map((key) => (
                    <FormControlLabel
                      key={key}
                      sx={{ ml: 0 }}
                      control={
                        <Checkbox
                          size="small"
                          checked={selected.has(key)}
                          disabled={busy}
                          onChange={(event) => toggle(key, event.target.checked)}
                        />
                      }
                      label={<Typography variant="body2">{PERMISSION_LABELS[key]}</Typography>}
                    />
                  ))}
                </Box>
              </Box>
            );
          })}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          キャンセル
        </Button>
        <Button variant="contained" onClick={() => void save()} disabled={busy || name.trim().length === 0}>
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
  role: string;
  isAdmin: boolean;
  level: PermissionLevel;
  editable: boolean;
};

/** グループ内メンバーの権限段階。グループ管理権限を持つ人が開く。 */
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
            <Chip size="small" variant="outlined" label={member.role} />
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
