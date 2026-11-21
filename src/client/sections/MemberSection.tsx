import { Alert, Avatar, Box, Button, Chip, MenuItem, Stack, TextField, Typography } from "@mui/material";
import ContentCopyOutlinedIcon from "@mui/icons-material/ContentCopyOutlined";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import { useCallback, useEffect, useState } from "react";
import {
  INVITE_APPROVAL_LABELS,
  inviteJoinUrl,
  type InviteApproval,
  type MyOrg,
  type OrgMember,
  type OrganizationRole,
} from "../../shared/orgs";
import { api, cacheGet } from "../api";
import { ListSkeleton } from "../Loading";
import { Segmented } from "../Segmented";

type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  status: "pending" | "active" | "suspended";
  emailVerified: boolean;
  createdAt: string;
};

/**
 * メンバー管理。/home に埋め込んで使う。
 * 組織に所属していれば組織メンバーの承認・役職・停止、owner は全アカウントの停止。
 */
export function MemberSection({
  currentUserId,
  org,
  isOwner,
}: {
  currentUserId: string;
  org: MyOrg | null;
  isOwner: boolean;
}) {
  return org ? (
    <OrgMembers currentUserId={currentUserId} org={org} />
  ) : (
    <GlobalMembers currentUserId={currentUserId} isOwner={isOwner} />
  );
}

function SectionBar({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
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
      <Typography variant="h6">{title}</Typography>
      <Box sx={{ flexGrow: 1 }} />
      {children}
    </Stack>
  );
}

function matches(terms: string[], member: { name: string; email: string; userId: string }) {
  return terms.every((term) =>
    [member.name, member.email, member.userId].some((field) =>
      field.toLowerCase().includes(term),
    ),
  );
}

const STATUS_ORDER: Array<{ key: OrgMember["status"]; title: string }> = [
  { key: "pending", title: "承認待ち" },
  { key: "active", title: "有効" },
  { key: "suspended", title: "停止中" },
];

function OrgMembers({ currentUserId, org }: { currentUserId: string; org: MyOrg }) {
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [roles, setRoles] = useState<OrganizationRole[]>([]);
  const [inviteCode, setInviteCode] = useState<string | null>(org.inviteCode);
  const [inviteApproval, setInviteApproval] = useState<InviteApproval>(org.inviteApproval ?? "manual");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const orgId = org.org.id;

  const load = useCallback(async () => {
    const cached = cacheGet<{ members: OrgMember[] }>(`/orgs/${orgId}/members`);
    if (cached) setMembers(cached.members);
    try {
      const [memberData, roleData, meData] = await Promise.all([
        api<{ members: OrgMember[] }>(`/orgs/${orgId}/members`),
        api<{ roles: OrganizationRole[] }>(`/orgs/${orgId}/roles`),
        api<{ org: MyOrg | null }>("/orgs/me"),
      ]);
      setMembers(memberData.members);
      setRoles(roleData.roles);
      setInviteCode(meData.org?.inviteCode ?? null);
      setInviteApproval(meData.org?.inviteApproval ?? "manual");
      setError(null);
    } catch {
      setError("メンバーを取得できませんでした");
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(userId: string, action: "approve" | "suspend" | "remove", roleId?: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (action === "remove") {
        await api(`/orgs/${orgId}/members/${userId}`, { method: "DELETE" });
      } else if (action === "approve") {
        await api(`/orgs/${orgId}/members/${userId}/approve`, {
          method: "POST",
          body: JSON.stringify(roleId ? { roleId } : {}),
        });
      } else {
        await api(`/orgs/${orgId}/members/${userId}/suspend`, { method: "POST" });
      }
      await load();
    } catch {
      setError(
        action === "approve"
          ? "承認できませんでした。メール確認が済んでいるか確認してください。"
          : action === "remove"
            ? "削除できませんでした"
            : "操作できませんでした",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(userId: string, roleId: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/orgs/${orgId}/members/${userId}/role`, {
        method: "POST",
        body: JSON.stringify({ roleId }),
      });
      await load();
    } catch {
      setError("役職を変更できませんでした");
    } finally {
      setBusy(false);
    }
  }

  async function rotateInviteCode() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const data = await api<{ inviteCode: string }>(`/orgs/${orgId}/invite-code/rotate`, {
        method: "POST",
      });
      setInviteCode(data.inviteCode);
      setNotice("招待コードを再発行しました。古いコードは使えなくなります。");
    } catch {
      setError("招待コードを再発行できませんでした");
    } finally {
      setBusy(false);
    }
  }

  async function changeApproval(next: InviteApproval) {
    if (next === inviteApproval) return;
    const previous = inviteApproval;
    setInviteApproval(next);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api(`/orgs/${orgId}`, {
        method: "PATCH",
        body: JSON.stringify({ inviteApproval: next }),
      });
      setNotice(
        next === "auto"
          ? "招待リンクから来た人は、承認を待たずに使い始められます。"
          : "招待リンクから来た人は、あなたの承認を待つようになります。",
      );
    } catch {
      setInviteApproval(previous);
      setError("参加の扱いを変更できませんでした");
    } finally {
      setBusy(false);
    }
  }

  const inviteLink = inviteCode ? inviteJoinUrl(window.location.origin, inviteCode) : null;
  const activeCount = members.filter((member) => member.status === "active").length;
  const remainingToThree = Math.max(0, 3 - activeCount);
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);

  return (
    <Box>
      <SectionBar title={`${org.org.name} のメンバー`}>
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
      </SectionBar>

      {inviteCode && (
        <Box sx={{ mb: 2, p: 1.5, border: "1px solid", borderColor: "divider" }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            sx={{ alignItems: { sm: "center" } }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              招待コード
            </Typography>
            <Typography
              component="code"
              sx={{ fontFamily: "monospace", fontSize: 16, letterSpacing: "0.16em", flexGrow: 1 }}
            >
              {inviteCode}
            </Typography>
            <Button
              size="small"
              startIcon={<ContentCopyOutlinedIcon />}
              onClick={() => {
                void navigator.clipboard?.writeText(inviteCode);
                setNotice("招待コードをコピーしました");
              }}
            >
              コピー
            </Button>
            <Button
              size="small"
              startIcon={<RefreshOutlinedIcon />}
              disabled={busy}
              onClick={() => void rotateInviteCode()}
              sx={{ color: "text.secondary" }}
            >
              再発行
            </Button>
          </Stack>

          {inviteLink && (
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1}
              sx={{
                alignItems: { sm: "center" },
                mt: 1.5,
                pt: 1.5,
                borderTop: "1px dashed",
                borderColor: "divider",
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                招待リンク
              </Typography>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ flexGrow: 1, wordBreak: "break-all", fontSize: 13 }}
              >
                {inviteLink}
              </Typography>
              <Button
                size="small"
                variant="contained"
                startIcon={<ContentCopyOutlinedIcon />}
                onClick={() => {
                  void navigator.clipboard?.writeText(inviteLink);
                  setNotice("招待リンクをコピーしました。LINE やメールに貼るだけで参加できます。");
                }}
              >
                リンクをコピー
              </Button>
            </Stack>
          )}

          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            sx={{ alignItems: { sm: "center" }, mt: 1.5, pt: 1.5, borderTop: "1px dashed", borderColor: "divider" }}
          >
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                招待から参加したとき
              </Typography>
              <Typography variant="caption" color="text.secondary">
                身内だけで使うグループは「承認なし」にすると、リンクを開いた時点で使い始められます。
              </Typography>
            </Box>
            <Segmented<InviteApproval>
              value={inviteApproval}
              onChange={(next) => void changeApproval(next)}
              items={[
                { value: "manual", label: INVITE_APPROVAL_LABELS.manual },
                { value: "auto", label: INVITE_APPROVAL_LABELS.auto },
              ]}
            />
          </Stack>
        </Box>
      )}

      {remainingToThree > 0 && inviteLink && (
        <Box sx={{ mb: 2, p: 1.5, border: "1px solid", borderColor: "divider" }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
            あと {remainingToThree} 人で、このグループがはじまります
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, lineHeight: 1.7 }}>
            ひとりで使っていても構いません。3 人くらいになると、決定事項・タスク・出欠が
            かみ合ってきます。招待リンクを送るだけなので、登録の説明は要りません。
          </Typography>
          <Button
            size="small"
            variant="outlined"
            startIcon={<ContentCopyOutlinedIcon />}
            onClick={() => {
              void navigator.clipboard?.writeText(inviteLink);
              setNotice("招待リンクをコピーしました。");
            }}
          >
            招待リンクをコピー
          </Button>
        </Box>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      {loading ? (
        <ListSkeleton count={5} height={68} />
      ) : (
        <Stack spacing={3}>
          {STATUS_ORDER.map((group) => {
            const rows = members.filter(
              (member) => member.status === group.key && matches(terms, member),
            );
            return (
              <Box key={group.key}>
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
                  {group.title} ({rows.length})
                </Typography>
                <Stack spacing={1}>
                  {rows.map((member) => (
                    <MemberRow
                      key={member.userId}
                      member={member}
                      roles={roles}
                      isSelf={member.userId === currentUserId}
                      busy={busy}
                      onApprove={() => void act(member.userId, "approve")}
                      onSuspend={() => void act(member.userId, "suspend")}
                      onRemove={() => void act(member.userId, "remove")}
                      onRoleChange={(roleId) => void changeRole(member.userId, roleId)}
                    />
                  ))}
                  {rows.length === 0 && (
                    <Typography variant="body2" color="text.secondary" sx={{ px: 1 }}>
                      該当するメンバーはいません
                    </Typography>
                  )}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}

function MemberRow({
  member,
  roles,
  isSelf,
  busy,
  onApprove,
  onSuspend,
  onRemove,
  onRoleChange,
}: {
  member: OrgMember;
  roles: OrganizationRole[];
  isSelf: boolean;
  busy: boolean;
  onApprove: () => void;
  onSuspend: () => void;
  onRemove: () => void;
  onRoleChange: (roleId: string) => void;
}) {
  const adminRole = roles.find((role) => role.isAdmin);
  const isOwnerRow = member.roleName === "オーナー";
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
          <Chip
            size="small"
            label={member.roleName ?? "未承認"}
            variant={member.isAdmin ? "filled" : "outlined"}
            sx={{ height: 20, fontSize: 11 }}
          />
        </Stack>
        <Typography variant="body2" color="text.secondary" noWrap>
          {member.email}
        </Typography>
        <Typography
          variant="caption"
          sx={{
            display: "block",
            fontFamily: "monospace",
            fontSize: 11,
            wordBreak: "break-all",
            color: "text.secondary",
          }}
        >
          {member.userId}
        </Typography>
      </Box>

      {member.status === "pending" && (
        <Chip size="small" label="承認待ち" sx={{ bgcolor: "rgba(255, 149, 0, 0.12)", color: "warning.main" }} />
      )}
      {member.status === "suspended" && <Chip size="small" label="停止中" variant="outlined" />}

      {!isOwnerRow && roles.length > 0 && (
        <TextField
          select
          size="small"
          value={member.roleId ?? adminRole?.id ?? ""}
          disabled={busy || member.isAdmin}
          onChange={(event) => onRoleChange(event.target.value)}
          slotProps={{ select: { inputProps: { "aria-label": `${member.name} の役職` } } }}
          sx={{ width: 160 }}
        >
          {roles.map((role) => (
            <MenuItem key={role.id} value={role.id}>
              {role.name}
            </MenuItem>
          ))}
        </TextField>
      )}

      {!isSelf && member.status === "pending" && (
        <Button variant="contained" size="small" onClick={onApprove} disabled={busy} sx={{ height: 32 }}>
          承認
        </Button>
      )}
      {!isSelf && member.status === "active" && !isOwnerRow && !member.isAdmin && (
        <Button size="small" onClick={onSuspend} disabled={busy} sx={{ height: 32, color: "text.secondary" }}>
          停止
        </Button>
      )}
      {!isSelf && member.status === "suspended" && (
        <Button size="small" onClick={onApprove} disabled={busy} sx={{ height: 32 }}>
          再開
        </Button>
      )}
      {!isSelf && !isOwnerRow && (
        <Button size="small" onClick={onRemove} disabled={busy} sx={{ height: 32, color: "error.main" }}>
          削除
        </Button>
      )}
    </Box>
  );
}

/** 組織に属していない owner 向け: 全アカウントの停止・再開。 */
function GlobalMembers({ currentUserId, isOwner }: { currentUserId: string; isOwner: boolean }) {
  const [members, setMembers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await api<{ users: AdminUser[] }>("/admin/users");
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

  async function act(id: string, action: "approve" | "suspend") {
    try {
      await api(`/admin/users/${id}/${action}`, { method: "POST" });
      await load();
    } catch {
      setError("操作できませんでした");
    }
  }

  if (!isOwner) {
    return (
      <Box>
        <SectionBar title="メンバー" />
        <Typography variant="body2" color="text.secondary">
          組織に所属していないため、メンバーは表示できません。
        </Typography>
      </Box>
    );
  }

  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = members
    .filter((member) =>
      terms.every((term) =>
        [member.name, member.email, member.id].some((field) => field.toLowerCase().includes(term)),
      ),
    )
    .sort((a, b) => (a.name < b.name ? -1 : 1));

  return (
    <Box>
      <SectionBar title="全アカウント">
        <TextField
          size="small"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="名前・メール・IDで検索"
          slotProps={{ htmlInput: { "aria-label": "アカウントを検索" } }}
          sx={{ width: { xs: 140, sm: 220 } }}
        />
        <Button onClick={() => void load()} sx={{ color: "text.secondary" }}>
          更新
        </Button>
      </SectionBar>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {loading ? (
        <ListSkeleton count={5} height={60} />
      ) : (
        <Stack spacing={1}>
          {rows.map((member) => (
            <Box
              key={member.id}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 2,
                p: 1.5,
                border: "1px solid",
                borderColor: "divider",
              }}
            >
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                  {member.name}
                  {member.id === currentUserId && " (自分)"}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {member.email}
                </Typography>
              </Box>
              <Chip size="small" variant="outlined" label={member.status} />
              {member.id !== currentUserId && member.role !== "owner" && (
                <Button
                  size="small"
                  onClick={() => void act(member.id, member.status === "suspended" ? "approve" : "suspend")}
                  sx={{ height: 32, color: "text.secondary" }}
                >
                  {member.status === "suspended" ? "再開" : "停止"}
                </Button>
              )}
            </Box>
          ))}
          {rows.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              該当するアカウントはいません
            </Typography>
          )}
        </Stack>
      )}
    </Box>
  );
}
