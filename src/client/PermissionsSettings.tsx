import {
  Alert,
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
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
import { api } from "./api";

type Role = "facilitator" | "member";
type Matrix = Record<Role, Set<PermissionKey>>;

const ROLES: Array<{ key: Role; label: string }> = [
  { key: "facilitator", label: "ファシリテーター" },
  { key: "member", label: "メンバー" },
];

/** 全体設定の権限マトリクス。オーナーだけが開く。 */
export function PermissionsMatrix() {
  const [matrix, setMatrix] = useState<Matrix>({
    facilitator: new Set(),
    member: new Set(),
  });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<Record<Role, PermissionKey[]>>("/admin/permissions");
      setMatrix({ facilitator: new Set(data.facilitator), member: new Set(data.member) });
      setLoaded(true);
      setError(null);
    } catch {
      setError("権限設定を取得できませんでした");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function toggle(role: Role, key: PermissionKey, checked: boolean) {
    setMatrix((current) => {
      const next = new Set(current[role]);
      if (checked) next.add(key);
      else next.delete(key);
      return { ...current, [role]: next };
    });
    setNotice(null);
  }

  async function save() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api("/admin/permissions", {
        method: "PUT",
        body: JSON.stringify({
          facilitator: CONFIGURABLE_PERMISSION_KEYS.filter((key) => matrix.facilitator.has(key)),
          member: CONFIGURABLE_PERMISSION_KEYS.filter((key) => matrix.member.has(key)),
        }),
      });
      setNotice("保存しました");
    } catch {
      setError("保存できませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}

      <Table size="small" sx={{ maxWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>操作</TableCell>
            {ROLES.map((role) => (
              <TableCell key={role.key} align="center">
                {role.label}
              </TableCell>
            ))}
            <TableCell align="center">オーナー</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {PERMISSION_GROUPS.map((group) => {
            const keys = group.keys.filter((key) => CONFIGURABLE_PERMISSION_KEYS.includes(key));
            if (keys.length === 0) return null;
            return [
              <TableRow key={`group-${group.label}`}>
                <TableCell
                  colSpan={4}
                  sx={{ fontWeight: 600, bgcolor: "action.hover", borderBottom: 0 }}
                >
                  {group.label}
                </TableCell>
              </TableRow>,
              ...keys.map((key) => (
                <TableRow key={key}>
                  <TableCell>{PERMISSION_LABELS[key]}</TableCell>
                  {ROLES.map((role) => (
                    <TableCell key={role.key} align="center" padding="checkbox">
                      <Checkbox
                        size="small"
                        checked={matrix[role.key].has(key)}
                        disabled={!loaded || busy}
                        onChange={(event) => toggle(role.key, key, event.target.checked)}
                        slotProps={{ input: { "aria-label": `${PERMISSION_LABELS[key]} (${role.label})` } }}
                      />
                    </TableCell>
                  ))}
                  <TableCell align="center">
                    <Chip size="small" label="全許可" variant="outlined" />
                  </TableCell>
                </TableRow>
              )),
            ];
          })}
        </TableBody>
      </Table>

      <Button variant="contained" onClick={() => void save()} disabled={busy || !loaded} sx={{ mt: 2 }}>
        保存
      </Button>
    </Box>
  );
}

type GroupPermissionMember = {
  userId: string;
  name: string;
  email: string;
  globalRole: string;
  groupRole: "member" | "facilitator";
  level: PermissionLevel;
  editable: boolean;
};

/** グループ内メンバーの権限段階。オーナーとそのグループのファシリテーターが開く。 */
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
            <Chip
              size="small"
              variant="outlined"
              label={member.groupRole === "facilitator" ? "ファシリテーター" : "メンバー"}
            />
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
        全体設定で許可されていない操作は、管理可でも使えません。
      </Typography>
    </Box>
  );
}
