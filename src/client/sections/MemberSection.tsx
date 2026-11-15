import { Alert, Avatar, Box, Button, Chip, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { api, cacheGet } from "../api";
import { ListSkeleton } from "../Loading";

type Member = {
  id: string;
  email: string;
  name: string;
  role: "owner" | "facilitator" | "member" | "guest";
  status: "pending" | "active" | "suspended";
  emailVerified: boolean;
  createdAt: string;
};

/** メンバーの承認・停止。/home に埋め込んで使う (オーナー専用)。 */
export function MemberSection({ currentUserId }: { currentUserId: string }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const cached = cacheGet<{ users: Member[] }>("/admin/users");
    if (cached) {
      setMembers(cached.users);
      setError(null);
      setLoading(false);
    }
    try {
      const data = await api<{ users: Member[] }>("/admin/users");
      setMembers(data.users);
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

  async function setRole(id: string, role: "member" | "facilitator") {
    try {
      await api(`/admin/users/${id}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      await load();
    } catch {
      setError("ロールを変更できませんでした");
    }
  }

  async function act(id: string, action: "approve" | "suspend") {
    try {
      await api(`/admin/users/${id}/${action}`, { method: "POST" });
      await load();
    } catch {
      setError(
        action === "approve"
          ? "承認できませんでした。メール確認が済んでいるか確認してください。"
          : "操作できませんでした",
      );
    }
  }

  const searchTerms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (member: Member) =>
    searchTerms.every((term) =>
      [member.name, member.email, member.id].some((field) => field.toLowerCase().includes(term)),
    );

  const groups = [
    { title: "承認待ち", members: members.filter((m) => m.emailVerified && m.status === "pending" && matches(m)) },
    { title: "メール未確認", members: members.filter((m) => !m.emailVerified && matches(m)) },
    { title: "有効", members: members.filter((m) => m.emailVerified && m.status === "active" && matches(m)) },
    { title: "停止中", members: members.filter((m) => m.emailVerified && m.status === "suspended" && matches(m)) },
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
      {loading ? (
        <ListSkeleton count={5} height={68} />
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
                    key={member.id}
                    member={member}
                    isSelf={member.id === currentUserId}
                    onApprove={() => void act(member.id, "approve")}
                    onSuspend={() => void act(member.id, "suspend")}
                    onRoleChange={(role) => void setRole(member.id, role)}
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
  isSelf,
  onApprove,
  onSuspend,
  onRoleChange,
}: {
  member: Member;
  isSelf: boolean;
  onApprove: () => void;
  onSuspend: () => void;
  onRoleChange: (role: "member" | "facilitator") => void;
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
        </Stack>
        <Typography variant="body2" color="text.secondary" noWrap>
          {member.email}
        </Typography>
        <Typography
          variant="caption"
          sx={{ display: "block", fontFamily: "monospace", fontSize: 11, wordBreak: "break-all", color: "text.secondary" }}
        >
          {member.id}
        </Typography>
      </Box>

      {!member.emailVerified ? (
        <Chip size="small" label="メール未確認" variant="outlined" />
      ) : member.status === "pending" ? (
        <Chip size="small" label="承認待ち" sx={{ bgcolor: "rgba(255, 149, 0, 0.12)", color: "warning.main" }} />
      ) : member.status === "suspended" ? (
        <Chip size="small" label="停止中" variant="outlined" />
      ) : (
        <Chip size="small" label="有効" sx={{ bgcolor: "rgba(52, 199, 89, 0.12)", color: "success.main" }} />
      )}

      {member.status === "active" && member.role !== "owner" && member.role !== "guest" && (
        <TextField
          select
          size="small"
          value={member.role}
          onChange={(event) => onRoleChange(event.target.value as "member" | "facilitator")}
          slotProps={{ select: { inputProps: { "aria-label": `${member.name} のロール` } } }}
          sx={{ width: 150 }}
        >
          <MenuItem value="member">メンバー</MenuItem>
          <MenuItem value="facilitator">ファシリテーター</MenuItem>
        </TextField>
      )}

      {!isSelf && member.emailVerified && member.status === "pending" && (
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
