import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import EventAvailableOutlinedIcon from "@mui/icons-material/EventAvailableOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import InsightsOutlinedIcon from "@mui/icons-material/InsightsOutlined";
import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import type { Group, GroupMember } from "../shared/domain";
import type { AppRole } from "../shared/tasks";
import { api } from "./api";
import { Board } from "./Board";
import { DecisionsPage } from "./DecisionsPage";
import { EventsPage } from "./EventsPage";
import { FileDetailPage } from "./FileDetailPage";
import { FilesPage } from "./FilesPage";
import { GoWithMePage } from "./GoWithMePage";
import { HistoryPage } from "./HistoryPage";
import { LogsPage } from "./LogsPage";
import { PageHeader } from "./PageHeader";
import { usePermissions } from "./permissions";
import { SettingsPage } from "./SettingsPage";
import { SurveyPage } from "./SurveyPage";
import { VerticalNav } from "./VerticalNav";

type TabKey =
  | "board"
  | "decisions"
  | "events"
  | "logs"
  | "files"
  | "surveys"
  | "go-with-me"
  | "history"
  | "members"
  | "settings";

const TAB_LABELS: Record<TabKey, string> = {
  board: "ボード",
  decisions: "決定事項",
  events: "出欠",
  logs: "ログ",
  files: "ファイル",
  surveys: "アンケート",
  "go-with-me": "go-with-me",
  history: "履歴",
  members: "メンバー",
  settings: "設定",
};

const TAB_ICONS: Record<TabKey, typeof DashboardOutlinedIcon> = {
  board: DashboardOutlinedIcon,
  decisions: PushPinOutlinedIcon,
  events: EventAvailableOutlinedIcon,
  logs: ForumOutlinedIcon,
  files: FolderOutlinedIcon,
  surveys: InsightsOutlinedIcon,
  "go-with-me": AutoAwesomeOutlinedIcon,
  history: HistoryOutlinedIcon,
  members: PeopleOutlinedIcon,
  settings: SettingsOutlinedIcon,
};

type AdminUser = { id: string; name: string; email: string; role: string; status: string };

export function GroupView({
  groupId,
  role,
  userId,
  aiEnabled,
  version,
  onChanged,
}: {
  groupId: string;
  role: AppRole;
  userId: string;
  aiEnabled: boolean;
  version: number;
  onChanged: () => void;
}) {
  const [group, setGroup] = useState<Group | null>(null);
  const [tab, setTab] = useState<TabKey>("board");
  const [error, setError] = useState<string | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [fileDirty, setFileDirty] = useState(false);

  const isOwner = role === "owner";
  const { can, canManageGroup } = usePermissions();
  const showSettings = isOwner || canManageGroup || can("export.run");

  const load = useCallback(async () => {
    try {
      const data = await api<{ group: Group }>(`/groups/${groupId}`);
      setGroup(data.group);
      setError(null);
    } catch {
      setError("グループを表示できません。割り当てを確認してください。");
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const tabs: TabKey[] = [
    "board",
    "decisions",
    "events",
    "logs",
    "files",
    "surveys",
    "go-with-me",
    ...(isOwner ? (["history", "members"] as TabKey[]) : []),
    ...(showSettings ? (["settings"] as TabKey[]) : []),
  ];

  if (error) {
    return (
      <Box>
        <Alert severity="error">{error}</Alert>
      </Box>
    );
  }

  const switchTab = (next: TabKey) => {
    if (fileDirty && !confirm("保存していない変更があります。移動しますか?")) return;
    setFileId(null);
    setTab(next);
  };

  return (
    <Box>
      <PageHeader title={group?.name ?? "グループ"} description={group?.description ?? undefined} />

      <Box sx={{ display: { xs: "block", md: "flex" }, gap: 4, alignItems: "flex-start" }}>
        {/* デスクトップ: サブタブを左の縦リストに置く */}
        <Box
          sx={{
            display: { xs: "none", md: "block" },
            width: 200,
            flexShrink: 0,
            position: "sticky",
            top: 80,
          }}
        >
          <VerticalNav
            items={tabs.map((key) => ({ key, label: TAB_LABELS[key], icon: TAB_ICONS[key] }))}
            value={tab}
            onChange={switchTab}
            ariaLabel="グループ内ナビゲーション"
          />
        </Box>

        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          {/* モバイル: 横スクロールのタブ */}
          <Tabs
            value={tab}
            onChange={(_, value: TabKey) => switchTab(value)}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{
              display: { xs: "flex", md: "none" },
              mx: { xs: -2, md: 0 },
              mb: 3,
              "& .MuiTab-root": { alignItems: "center", gap: 0.5 },
            }}
          >
            {tabs.map((key) => {
              const Icon = TAB_ICONS[key];
              return (
                <Tab
                  key={key}
                  value={key}
                  label={TAB_LABELS[key]}
                  icon={<Icon sx={{ fontSize: 18 }} />}
                  iconPosition="start"
                />
              );
            })}
          </Tabs>

          {fileId ? (
            <FileDetailPage
              fileId={fileId}
              onBack={() => setFileId(null)}
              onChanged={onChanged}
              onDirtyChange={setFileDirty}
            />
          ) : (
            <>
              {tab === "board" && (
                <Board version={version} groupId={groupId} groupName={group?.name} onOpenFile={setFileId} />
              )}
              {tab === "decisions" && <DecisionsPage version={version} groupId={groupId} />}
              {tab === "events" && <EventsPage version={version} userId={userId} groupId={groupId} />}
              {tab === "logs" && <LogsPage version={version} groupId={groupId} />}
              {tab === "files" && <FilesPage version={version} groupId={groupId} onOpenFile={setFileId} />}
              {tab === "surveys" && (
                <SurveyPage version={version} groupId={groupId} onChanged={onChanged} />
              )}
              {tab === "go-with-me" && (
                <GoWithMePage
                  groupId={groupId}
                  aiEnabled={aiEnabled}
                  version={version}
                  onChanged={onChanged}
                />
              )}
              {tab === "history" && isOwner && <HistoryPage version={version} />}
              {tab === "members" && isOwner && <GroupMembersPanel groupId={groupId} />}
              {tab === "settings" && showSettings && (
                <SettingsPage
                  version={version}
                  groupId={groupId}
                  role={role}
                  showTally={role === "owner"}
                />
              )}
            </>
          )}
        </Box>
      </Box>
    </Box>
  );
}

function GroupMembersPanel({ groupId }: { groupId: string }) {
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [candidates, setCandidates] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [addUserId, setAddUserId] = useState("");

  const load = useCallback(async () => {
    try {
      const [groupData, userData] = await Promise.all([
        api<{ members: GroupMember[] }>(`/groups/${groupId}`),
        api<{ users: AdminUser[] }>("/admin/users"),
      ]);
      setMembers(groupData.members);
      setCandidates(userData.users.filter((user) => user.status === "active" && user.role !== "guest"));
      setError(null);
    } catch {
      setError("メンバーを取得できませんでした");
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    if (!addUserId) return;
    try {
      await api(`/groups/${groupId}/members`, {
        method: "POST",
        body: JSON.stringify({ userId: addUserId, role: "member" }),
      });
      setAddUserId("");
      await load();
    } catch {
      setError("追加できませんでした");
    }
  }

  async function setRole(userId: string, role: "member" | "facilitator") {
    await api(`/groups/${groupId}/members`, {
      method: "POST",
      body: JSON.stringify({ userId, role }),
    });
    await load();
  }

  async function remove(userId: string) {
    await api(`/groups/${groupId}/members/${userId}`, { method: "DELETE" });
    await load();
  }

  const available = candidates.filter((user) => !members.some((member) => member.userId === user.id));

  return (
    <Box sx={{ maxWidth: 720 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        <TextField
          select
          size="small"
          label="メンバーを追加"
          value={addUserId}
          onChange={(event) => setAddUserId(event.target.value)}
          fullWidth
          slotProps={{ select: { displayEmpty: true } }}
        >
          <MenuItem value="">選択してください</MenuItem>
          {available.map((user) => (
            <MenuItem key={user.id} value={user.id}>
              {user.name} ({user.email})
            </MenuItem>
          ))}
        </TextField>
        <Button variant="contained" onClick={() => void add()} disabled={!addUserId} sx={{ height: 40 }}>
          追加
        </Button>
      </Stack>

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
            <TextField
              select
              size="small"
              value={member.role}
              onChange={(event) => void setRole(member.userId, event.target.value as "member" | "facilitator")}
              sx={{ width: 150 }}
            >
              <MenuItem value="member">メンバー</MenuItem>
              <MenuItem value="facilitator">ファシリテーター</MenuItem>
            </TextField>
            <IconButton aria-label="削除" onClick={() => void remove(member.userId)}>
              <DeleteOutlinedIcon fontSize="small" />
            </IconButton>
          </Box>
        ))}
        {members.length === 0 && (
          <Chip label="メンバーがいません" variant="outlined" sx={{ alignSelf: "flex-start" }} />
        )}
      </Stack>
    </Box>
  );
}
