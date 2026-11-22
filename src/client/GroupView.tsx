import ArrowBackOutlinedIcon from "@mui/icons-material/ArrowBackOutlined";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import CategoryOutlinedIcon from "@mui/icons-material/CategoryOutlined";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import EventAvailableOutlinedIcon from "@mui/icons-material/EventAvailableOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import type { Group, GroupMember } from "../shared/domain";
import type { AppRole } from "../shared/tasks";
import { api, cacheGet } from "./api";
import { Board } from "./Board";
import { CalendarPage } from "./CalendarPage";
import { DecisionsPage } from "./DecisionsPage";
import { EventsPage } from "./EventsPage";
import { FileDetailPage } from "./FileDetailPage";
import { FilesPage } from "./FilesPage";
import { GoWithMePage } from "./GoWithMePage";
import { HistoryPage } from "./HistoryPage";
import { Loading } from "./Loading";
import { LogsPage } from "./LogsPage";
import { PageHeader } from "./PageHeader";
import { navigate } from "./router";
import { usePermissions } from "./permissions";
import { Segmented } from "./Segmented";
import { SettingsPage } from "./SettingsPage";
import { SurveyPage } from "./SurveyPage";
import { VerticalNav } from "./VerticalNav";
import { useConfirm } from "./confirm";

type TabKey =
  | "board"
  | "calendar"
  | "decisions"
  | "events"
  | "logs"
  | "elements"
  | "go-with-me"
  | "history"
  | "members"
  | "settings";

type ElementView = "files" | "surveys";
/** 「設定」タブ内のサブビュー。履歴・メンバーはオーナーのみ。 */
type SettingsView = "basic" | "members" | "history";

const TAB_LABELS: Record<TabKey, string> = {
  board: "ボード",
  calendar: "カレンダー",
  decisions: "決定事項",
  events: "出欠",
  logs: "議事録",
  elements: "要素",
  "go-with-me": "go-with-me",
  history: "履歴",
  members: "メンバー",
  settings: "設定",
};

const TAB_ICONS: Record<TabKey, typeof DashboardOutlinedIcon> = {
  board: DashboardOutlinedIcon,
  calendar: CalendarMonthOutlinedIcon,
  decisions: PushPinOutlinedIcon,
  events: EventAvailableOutlinedIcon,
  logs: ForumOutlinedIcon,
  elements: CategoryOutlinedIcon,
  "go-with-me": AutoAwesomeOutlinedIcon,
  history: HistoryOutlinedIcon,
  members: PeopleOutlinedIcon,
  settings: SettingsOutlinedIcon,
};

type AdminUser = { id: string; name: string; email: string; role: string; status: string };

/** グループ内のロール表示はアカウントのロールに統一する。 */
const ROLE_LABELS: Record<string, string> = {
  owner: "オーナー",
  facilitator: "ファシリテーター",
  member: "メンバー",
  guest: "ゲスト",
};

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
  const [tab, setTab] = useState<TabKey>(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    return requested && Object.hasOwn(TAB_LABELS, requested) ? (requested as TabKey) : "board";
  });
  const [elementView, setElementView] = useState<ElementView>("files");
  const [settingsView, setSettingsView] = useState<SettingsView>("basic");
  const [surveyFocus, setSurveyFocus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [fileDirty, setFileDirty] = useState(false);

  const isOwner = role === "owner";
  const { can, canManageGroup } = usePermissions();
  const confirmDialog = useConfirm();
  const showSettings = isOwner || canManageGroup || can("export.run");

  const load = useCallback(async () => {
    const cached = cacheGet<{ group: Group }>(`/groups/${groupId}`);
    if (cached) {
      setGroup(cached.group);
      setError(null);
    }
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

  // 履歴・メンバーは個別タブではなく「設定」タブ配下に置き、グループ内の行き先を絞る。
  const tabs: TabKey[] = [
    "board",
    "calendar",
    "decisions",
    "events",
    "logs",
    "elements",
    "go-with-me",
    ...(showSettings ? (["settings"] as TabKey[]) : []),
  ];

  const settingsItems: Array<{ value: SettingsView; label: string }> = [
    { value: "basic", label: "グループ設定" },
  ];
  if (isOwner) {
    settingsItems.push(
      { value: "members", label: "メンバー" },
      { value: "history", label: "履歴" },
    );
  }

  const tabsKey = tabs.join(",");

  // 検索結果・通知・ボードのカードからの ?tab= / ?file= / ?survey= を反映する。
  // 既にグループ画面に居る場合も popstate で追従する。
  useEffect(() => {
    const apply = () => {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("tab");
      if (requested && tabs.includes(requested as TabKey)) {
        setTab(requested as TabKey);
      }
      const taskId = params.get("task");
      if (taskId) setTab("board");
      const file = params.get("file");
      if (file) {
        setFileId(file);
        setTab("elements");
      }
      const surveyId = params.get("survey");
      if (surveyId) {
        setSurveyFocus(surveyId);
        setFileId(null);
        setElementView("surveys");
        setTab("elements");
      }
    };
    apply();
    window.addEventListener("popstate", apply);
    return () => window.removeEventListener("popstate", apply);
    // tabs は毎レンダー新しい配列なので、中身の文字列で比較する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabsKey]);

  // 権限が無いタブ (設定など) を URL で指定された場合はボードに戻す。
  useEffect(() => {
    if (!tabs.includes(tab)) setTab("board");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabsKey, tab]);

  if (error) {
    return (
      <Box>
        <Alert severity="error">{error}</Alert>
      </Box>
    );
  }

  if (!group) {
    return <Loading label="グループを読み込み中..." />;
  }

  const switchTab = async (next: TabKey) => {
    if (fileDirty && !(await confirmDialog({ title: "保存していない変更があります", message: "移動しますか?", confirmLabel: "移動する" }))) return;
    setFileId(null);
    setTab(next);
    window.history.replaceState(
      null,
      "",
      next === "board"
        ? `/groups/${encodeURIComponent(groupId)}`
        : `/groups/${encodeURIComponent(groupId)}?tab=${encodeURIComponent(next)}`,
    );
  };

  /** カレンダーから開いたタスクは、ボードの ?task= 詳細に引き継ぐ。 */
  const openTaskFromCalendar = (id: string) => {
    window.history.replaceState(
      null,
      "",
      `/groups/${encodeURIComponent(groupId)}?task=${encodeURIComponent(id)}`,
    );
    setTab("board");
  };

  const openFile = (id: string) => {
    setFileId(id);
    window.history.replaceState(
      null,
      "",
      `/groups/${encodeURIComponent(groupId)}?file=${encodeURIComponent(id)}`,
    );
  };

  const closeFile = () => {
    setFileId(null);
    setTab("elements");
    window.history.replaceState(
      null,
      "",
      `/groups/${encodeURIComponent(groupId)}?tab=elements`,
    );
  };

  return (
    <Box>
      <Button
        startIcon={<ArrowBackOutlinedIcon sx={{ fontSize: 16 }} />}
        onClick={() => navigate("/home")}
        sx={{ px: 0, border: 0, bgcolor: "transparent", color: "text.secondary", mb: 0.5, fontSize: 12.5, "&:hover": { bgcolor: "transparent", color: "text.primary" } }}
      >
        ホームに戻る
      </Button>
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
          {/* モバイル: 横スクロールのタブ。スクロール中も切替できるようヘッダーの下に固定する。 */}
          <Tabs
            value={tab}
            onChange={(_, value: TabKey) => switchTab(value)}
            variant="scrollable"
            scrollButtons={false}
            allowScrollButtonsMobile
            sx={{
              display: { xs: "flex", md: "none" },
              mx: { xs: -2, md: 0 },
              mb: 3,
              position: { xs: "sticky", md: "static" },
              top: { xs: 56, md: 0 },
              zIndex: 10,
              bgcolor: "background.paper",
              borderBottom: "1px solid",
              borderColor: "divider",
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

          {/* タブ切替のたびに中身が浮き上がる */}
          <Box key={`${tab}-${fileId ?? ""}`} sx={{ animation: "ocFadeUp 300ms cubic-bezier(0.22, 1, 0.36, 1) both" }}>
          {fileId ? (
            <FileDetailPage
              fileId={fileId}
              onBack={closeFile}
              onChanged={onChanged}
              onDirtyChange={setFileDirty}
              version={version}
            />
          ) : (
            <>
              {tab === "board" && (
                <Board version={version} groupId={groupId} groupName={group?.name} currentUserId={userId} onOpenFile={openFile} />
              )}
              {tab === "calendar" && (
                <CalendarPage
                  groupId={groupId}
                  version={version}
                  onOpenTask={openTaskFromCalendar}
                  onOpenEvent={() => void switchTab("events")}
                />
              )}
              {tab === "decisions" && <DecisionsPage version={version} groupId={groupId} />}
              {tab === "events" && <EventsPage version={version} userId={userId} groupId={groupId} />}
              {tab === "logs" && <LogsPage version={version} groupId={groupId} />}
              {tab === "elements" && (
                <Box>
                  <Box sx={{ mb: 2 }}>
                    <Segmented
                      value={elementView}
                      onChange={setElementView}
                      items={[
                        { value: "files", label: "ファイル" },
                        { value: "surveys", label: "アンケート" },
                      ]}
                    />
                  </Box>
                  {elementView === "files" && (
                    <FilesPage version={version} groupId={groupId} onOpenFile={openFile} />
                  )}
                  {elementView === "surveys" && (
                    <SurveyPage
                      version={version}
                      groupId={groupId}
                      onChanged={onChanged}
                      focusId={surveyFocus}
                    />
                  )}
                </Box>
              )}
              {tab === "go-with-me" && (
                <GoWithMePage
                  groupId={groupId}
                  aiEnabled={aiEnabled}
                  version={version}
                  onChanged={onChanged}
                />
              )}
              {tab === "settings" && showSettings && (
                <Box sx={{ maxWidth: 720 }}>
                  <Box sx={{ mb: 2 }}>
                    <Segmented
                      value={settingsView}
                      onChange={setSettingsView}
                      items={settingsItems}
                    />
                  </Box>
                  {settingsView === "basic" && (
                    <SettingsPage version={version} groupId={groupId} role={role} />
                  )}
                  {settingsView === "members" && isOwner && (
                    <GroupMembersPanel
                      group={group}
                      onGroupChanged={load}
                      groupId={groupId}
                    />
                  )}
                  {settingsView === "history" && isOwner && <HistoryPage version={version} />}
                </Box>
              )}
            </>
          )}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function GroupMembersPanel({
  groupId,
  group,
  onGroupChanged,
}: {
  groupId: string;
  group: Group | null;
  onGroupChanged: () => Promise<void>;
}) {
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [candidates, setCandidates] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [addUserId, setAddUserId] = useState("");
  const [publicBusy, setPublicBusy] = useState(false);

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
        body: JSON.stringify({ userId: addUserId }),
      });
      setAddUserId("");
      await load();
    } catch {
      setError("追加できませんでした");
    }
  }

  async function remove(userId: string) {
    await api(`/groups/${groupId}/members/${userId}`, { method: "DELETE" });
    await load();
  }

  const available = candidates.filter((user) => !members.some((member) => member.userId === user.id));

  async function togglePublic(next: boolean) {
    if (!group) return;
    setPublicBusy(true);
    setError(null);
    try {
      await api(`/groups/${groupId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: group.name,
          description: group.description,
          isPublic: next,
        }),
      });
      await onGroupChanged();
    } catch {
      setError("公開設定を変更できませんでした");
    } finally {
      setPublicBusy(false);
    }
  }

  return (
    <Box sx={{ maxWidth: 720 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <FormControlLabel
        sx={{ m: 0, mb: 2, alignItems: "flex-start", gap: 1 }}
        disabled={!group || publicBusy}
        control={
          <Switch
            checked={!!group?.isPublic}
            onChange={(event) => void togglePublic(event.target.checked)}
          />
        }
        label={
          <Stack spacing={0.25}>
            <Typography sx={{ fontSize: 15, fontWeight: 600 }}>全員に公開する</Typography>
            <Typography variant="caption" color="text.secondary">
              オンにすると、未所属のメンバーもこのグループを一覧から見て閲覧できます (編集はメンバーのみ)。
            </Typography>
          </Stack>
        }
      />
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
              label={ROLE_LABELS[member.globalRole] ?? ROLE_LABELS[member.role]}
            />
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
