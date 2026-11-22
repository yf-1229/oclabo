import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { api, cacheGet } from "../api";
import { ListSkeleton } from "../Loading";

type Member = {
  userId: string;
  name: string;
  email: string;
  role: "owner" | "guest";
  roleId: string | null;
  roleName: string | null;
  isAdmin: boolean;
  status: "pending" | "active" | "suspended";
  accountStatus: "pending" | "active" | "suspended";
};

type Role = { id: string; name: string; isAdmin: boolean };

type OrgMe = {
  org: { id: string; name: string; inviteCode: string | null } | null;
  membership: { status: string; roleName: string | null; isAdmin: boolean } | null;
};

/** 組織メンバーの承認・停止・役職割当。Admin / owner が /home のメンバータブで使う。 */
export function MemberSection({ currentUserId }: { currentUserId: string }) {
  const [orgId, setOrgId] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const cached = cacheGet<OrgMe>("/orgs/me");
    try {
      const me = cached ?? (await api<OrgMe>("/orgs/me"));
      if (!me.org) {
        setOrgId(null);
        setMembers([]);
        setRoles([]);
        setError(null);
        return;
      }
      setOrgId(me.org.id);
      setInviteCode(me.org.inviteCode);
      const [memberData, roleData] = await Promise.all([
        api<{ members: Member[] }>(`/orgs/${me.org.id}/members`),
        api<{ roles: Role[] }>(`/orgs/${me.org.id}/roles`),
      ]);
      setMembers(memberData.members);
      setRoles(roleData.roles);
      setError(null);
    } catch {
      setError("メンバーを取得できませんでした");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(userId: string, action: "approve" | "suspend") {
    if (!orgId) return;
    try {
      await api(`/orgs/${orgId}/members/${userId}/${action}`, { method: "POST" });
      await load();
    } catch {
      setError(action === "approve" ? "承認できませんでした。" : "操作できませんでした");
    }
  }

  async function setRole(userId: string, roleId: string) {
    if (!orgId) return;
    try {
      await api(`/orgs/${orgId}/members/${userId}/role`, {
        method: "PUT",
        body: JSON.stringify({ roleId }),
      });
      await load();
    } catch {
      setError("役職を変更できませんでした");
    }
  }

  async function rotate() {
    if (!orgId) return;
    try {
      const data = await api<{ inviteCode: string }>(`/orgs/${orgId}/invite-code/rotate`, {
        method: "POST",
      });
      setInviteCode(data.inviteCode);
    } catch {
      setError("招待コードを再発行できませんでした");
    }
  }

  const searchTerms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (member: Member) =>
    searchTerms.every((term) =>
      [member.name, member.email, member.userId].some((field) =>
        field.toLowerCase().includes(term),
      ),
    );

  const groups = [
    { title: "承認待ち", members: members.filter((m) => m.status === "pending" && matches(m)) },
    { title: "有効", members: members.filter((m) => m.status === "active" && matches(m)) },
    { title: "停止中", members: members.filter((m) => m.status === "suspended" && matches(m)) },
  ];

  return (
    <Box>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          mx: { xs: -2, md: -4 },
          px: { xs: 2, md: 4 },
          mb: 1.5,
          pb: 1,
          gap: 1,
          flexWrap: "wrap",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography variant="h6">メンバー</Typography>
        <Box sx={{ flexGrow: 1 }} />
        <TextField
          size="small"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="名前・メール・IDで検索"
          slotProps={{ htmlInput: { "aria-label": "メンバーを検索" } }}
          sx={{ width: { xs: 140, sm: 220 } }}
        />
        <Button onClick={() => void load()} sx={{ color: "text.secondary" }}>
          更新
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {inviteCode && (
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 2, flexWrap: "wrap" }}>
          <Typography variant="body2" color="text.secondary">
            招待コード
          </Typography>
          <Chip
            label={inviteCode}
            sx={{ fontFamily: "monospace", letterSpacing: "0.12em" }}
          />
          <Button size="small" onClick={() => void rotate()}>
            再発行
          </Button>
        </Stack>
      )}

      {loading ? (
        <ListSkeleton count={5} height={68} />
      ) : !orgId ? (
        <Alert severity="info">組織に参加していないため、メンバーを管理できません。</Alert>
      ) : (
        <Stack spacing={3}>
          {groups.map((group) => (
            <Box key={group.title}>
              <Typography
                variant="subtitle2"
                sx={{
                  mb: 1,
                  pb: 0.5,
                  color: "text.secondary",
                  fontWeight: 600,
                  borderBottom: "1px solid",
                  borderColor: "divider",
                }}
              >
                {group.title} ({group.members.length})
              </Typography>
              <Stack spacing={1}>
                {group.members.map((member) => (
                  <MemberRow
                    key={member.userId}
                    member={member}
                    roles={roles}
                    isSelf={member.userId === currentUserId}
                    onApprove={() => void act(member.userId, "approve")}
                    onSuspend={() => void act(member.userId, "suspend")}
                    onRoleChange={(roleId) => void setRole(member.userId, roleId)}
                  />
                ))}
                {group.members.length === 0 && (
                  <Typography variant="body2" color="text.secondary" sx={{ px: 1 }}>
                    該当するメンバーはいません
                  </Typography>
                )}
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
}

function MemberRow({
  member,
  roles,
  isSelf,
  onApprove,
  onSuspend,
  onRoleChange,
}: {
  member: Member;
  roles: Role[];
  isSelf: boolean;
  onApprove: () => void;
  onSuspend: () => void;
  onRoleChange: (roleId: string) => void;
}) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        flexWrap: "wrap",
        p: 1.5,
        bgcolor: "background.paper",
        border: "1px solid",
        borderRadius: 1,
        borderColor: "divider",
      }}
    >
      <Avatar
        sx={{
          width: 36,
          height: 36,
          bgcolor: "action.hover",
          color: "primary.main",
          fontSize: 15,
          fontWeight: 600,
        }}
      >
        {member.name.slice(0, 1).toUpperCase()}
      </Avatar>

      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
            {member.name}
            {isSelf && " (自分)"}
          </Typography>
          {member.role === "owner" && (
            <Chip size="small" label="オーナー" sx={{ height: 20, fontSize: 11, bgcolor: "action.hover" }} />
          )}
          {member.isAdmin && <Chip size="small" label="Admin" sx={{ height: 20, fontSize: 11 }} />}
        </Stack>
        <Typography variant="body2" color="text.secondary" noWrap>
          {member.email}
        </Typography>
      </Box>

      {member.status === "pending" ? (
        <Chip size="small" label="承認待ち" sx={{ bgcolor: "rgba(255, 149, 0, 0.12)", color: "warning.main" }} />
      ) : member.status === "suspended" ? (
        <Chip size="small" label="停止中" variant="outlined" />
      ) : (
        <Chip size="small" label="有効" sx={{ bgcolor: "rgba(52, 199, 89, 0.12)", color: "success.main" }} />
      )}

      {member.role !== "owner" && (
        <TextField
          select
          size="small"
          value={member.roleId ?? ""}
          onChange={(event) => onRoleChange(event.target.value)}
          slotProps={{ select: { inputProps: { "aria-label": `${member.name} の役職` } } }}
          sx={{ width: 150 }}
        >
          <MenuItem value="" disabled>
            未割当
          </MenuItem>
          {roles.map((role) => (
            <MenuItem key={role.id} value={role.id}>
              {role.name}
            </MenuItem>
          ))}
        </TextField>
      )}

      {!isSelf && member.status === "pending" && (
        <Button variant="contained" size="small" onClick={onApprove} sx={{ height: 32 }}>
          承認
        </Button>
      )}
      {!isSelf && member.status === "active" && member.role !== "owner" && (
        <Button size="small" onClick={onSuspend} sx={{ height: 32, color: "text.secondary" }}>
          停止
        </Button>
      )}
      {!isSelf && member.status === "suspended" && (
        <Button size="small" onClick={onApprove} sx={{ height: 32 }}>
          再有効化
        </Button>
      )}
    </Box>
  );
}
