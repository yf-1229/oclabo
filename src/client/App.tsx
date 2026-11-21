import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import NotificationsIcon from "@mui/icons-material/Notifications";
import {
  Avatar,
  Badge,
  Box,
  Button,
  Container,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from "@mui/material";
import { useColorScheme } from "@mui/material/styles";
import { useCallback, useEffect, useState } from "react";
import type { MyOrg } from "../shared/orgs";
import type { SessionUser } from "../shared/tasks";
import { api, ApiError, clearCache } from "./api";
import { authClient } from "./auth-client";
import { AuthPage } from "./AuthPage";
import { GroupView } from "./GroupView";
import { HomeHub } from "./HomeHub";
import { HomePage } from "./HomePage";
import { JoinPage } from "./JoinPage";
import { Loading, LoadingBar } from "./Loading";
import { LegalPage } from "./LegalPage";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { OnboardingPage } from "./OnboardingPage";
import { PermissionsProvider } from "./permissions";
import { PreviewPage } from "./PreviewPage";
import { navigate, parseRoute, usePathname } from "./router";
import { StatusPage } from "./StatusPage";
import { Sunameri } from "./Sunameri";
import { useRealtime } from "./useRealtime";

type MeResponse = { user: SessionUser; org: MyOrg | null; preview?: boolean };

type State =
  | { kind: "loading" }
  | { kind: "anon" }
  | { kind: "error" }
  | { kind: "user"; user: SessionUser; org: MyOrg | null; preview: boolean };

export function App() {
  const pathname = usePathname();
  const route = parseRoute(pathname);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [version, setVersion] = useState(0);
  const [unread, setUnread] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const { user, org, preview } = await api<MeResponse>("/me");
      setState({ kind: "user", user, org, preview: !!preview });
    } catch (error) {
      setState(error instanceof ApiError && error.status === 401 ? { kind: "anon" } : { kind: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshUnread = useCallback(async () => {
    try {
      const data = await api<{ unread: number }>("/notifications");
      setUnread(data.unread);
    } catch {
      setUnread(0);
    }
  }, []);

  const user = state.kind === "user" ? state.user : null;
  const org = state.kind === "user" ? state.org : null;
  // 組織に所属していない共有ゲストはプレビュー専用。
  const preview = state.kind === "user" && state.preview;
  const authenticated =
    !!user &&
    !preview &&
    user.emailVerified &&
    user.status !== "suspended" &&
    (user.role === "owner" || org?.membership.status === "active");

  useEffect(() => {
    if (authenticated) void refreshUnread();
  }, [authenticated, refreshUnread, version]);

  useRealtime(() => setVersion((value) => value + 1), authenticated);

  // プレビュー専用のゲストは /preview 以外を表示できない。
  useEffect(() => {
    if (preview && route.name !== "preview") {
      navigate("/preview");
    }
  }, [preview, route.name]);

  // 未ログインは概要・プレビュー・招待リンク以外にアクセスできない。/home などは /login へ。
  useEffect(() => {
    if (
      state.kind === "anon" &&
      route.name !== "home" &&
      route.name !== "preview" &&
      route.name !== "join" &&
      route.name !== "terms" &&
      route.name !== "privacy" &&
      route.name !== "licenses" &&
      route.name !== "login"
    ) {
      navigate("/login");
    }
  }, [state, route.name]);

  // ログイン済みは /home を軸にする (概要・ログイン・グループ一覧・メンバー一覧は /home に集約)。
  useEffect(() => {
    if (
      authenticated &&
      (route.name === "login" ||
        route.name === "home" ||
        route.name === "preview" ||
        route.name === "join" ||
        route.name === "groups" ||
        route.name === "members")
    ) {
      navigate("/home");
    }
  }, [authenticated, route.name]);

  async function logout() {
    await authClient.signOut();
    // 別アカウントで前のユーザーのデータが一瞬表示されないようにする。
    clearCache();
    navigate("/");
    await load();
  }

  if (state.kind === "loading") {
    return <Loading />;
  }

  if (state.kind === "error") {
    return (
      <Box sx={{ p: 4 }}>
        <Typography gutterBottom>接続に失敗しました。</Typography>
        <Button variant="outlined" onClick={() => void load()}>
          再試行
        </Button>
      </Box>
    );
  }

  if (state.kind === "anon") {
    if (route.name === "join") return <JoinPage code={route.code} />;
    if (route.name === "home") return <HomePage authenticated={false} />;
    if (route.name === "preview") return <PreviewPage />;
    if (route.name === "terms") return <LegalPage doc="terms" />;
    if (route.name === "privacy") return <LegalPage doc="privacy" />;
    if (route.name === "licenses") return <LegalPage doc="licenses" />;
    return <AuthPage onAuthenticated={load} />;
  }

  const currentUser = state.user;
  if (!currentUser.emailVerified || currentUser.status === "suspended") {
    return <StatusPage user={currentUser} onLogout={logout} onRefresh={load} />;
  }

  if (preview) {
    return <PreviewPage onLogout={logout} />;
  }

  // 所属組織が無い / 承認待ち / 停止中はオンボーディング画面。
  if (currentUser.role !== "owner" && (!org || org.membership.status !== "active")) {
    return (
      <OnboardingPage
        user={currentUser}
        org={org}
        initialInviteCode={route.name === "join" ? route.code : null}
        onChanged={load}
        onLogout={logout}
      />
    );
  }

  // ログイン状態に関係なく、規約・ポリシー・ライセンスは専用ページで表示する。
  if (route.name === "terms" || route.name === "privacy" || route.name === "licenses") {
    return <LegalPage doc={route.name} />;
  }

  return (
    <AppShell
      user={currentUser}
      org={org}
      route={route}
      version={version}
      unread={unread}
      notificationsOpen={notificationsOpen}
      onOpenNotifications={() => setNotificationsOpen(true)}
      onCloseNotifications={() => setNotificationsOpen(false)}
      onChanged={() => setVersion((value) => value + 1)}
      onUnreadChange={() => void refreshUnread()}
      onUserChanged={(next) => setState((current) => (current.kind === "user" ? { ...current, user: next } : current))}
      onOrgChanged={load}
      onLogout={logout}
    />
  );
}

function AppShell({
  user,
  org,
  route,
  version,
  unread,
  notificationsOpen,
  onOpenNotifications,
  onCloseNotifications,
  onChanged,
  onUnreadChange,
  onUserChanged,
  onOrgChanged,
  onLogout,
}: {
  user: SessionUser;
  org: MyOrg | null;
  route: ReturnType<typeof parseRoute>;
  version: number;
  unread: number;
  notificationsOpen: boolean;
  onOpenNotifications: () => void;
  onCloseNotifications: () => void;
  onChanged: () => void;
  onUnreadChange: () => void;
  onUserChanged: (user: SessionUser) => void;
  onOrgChanged: () => Promise<void> | void;
  onLogout: () => void;
}) {
  const [accountMenu, setAccountMenu] = useState<HTMLElement | null>(null);
  const { mode, setMode } = useColorScheme();

  const modeLabels: Record<string, string> = {
    system: "端末の設定に合わせる",
    light: "ライト",
    dark: "ダーク",
  };

  let content;
  switch (route.name) {
    case "group":
      content = (
        <GroupView
          key={route.id}
          groupId={route.id}
          role={user.role}
          userId={user.id}
          aiEnabled={user.aiEnabled ?? true}
          version={version}
          onChanged={onChanged}
        />
      );
      break;
    case "notfound":
      content = (
        <Box>
          <Typography variant="h5" gutterBottom>
            ページが見つかりません
          </Typography>
          <Button onClick={() => navigate("/home")}>ホームへ</Button>
        </Box>
      );
      break;
    default:
      content = (
        <HomeHub
          user={user}
          org={org}
          version={version}
          onUserChanged={onUserChanged}
          onOrgChanged={onOrgChanged}
        />
      );
  }

  return (
    <>
      <Box
        component="header"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          // ヘッダーは全幅のフラットバー。ヘアライン下辺で本文と区切る。
          bgcolor: "background.paper",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <LoadingBar />
        <Container
          maxWidth={false}
          sx={{
            px: { xs: 1, md: 2 },
          }}
        >
          <Stack direction="row" sx={{ height: 52, alignItems: "center", gap: 1 }}>
            <Typography
              component="button"
              type="button"
              onClick={() => navigate("/home")}
              sx={{
                all: "unset",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                px: 1.5,
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: "-0.04em",
                color: "text.primary",
              }}
            >
              oclabo
            </Typography>
            <Box sx={{ display: "flex", alignItems: "center" }}>
              <Sunameri />
            </Box>
            <Box sx={{ flexGrow: 1 }} />
            <IconButton
              aria-label="通知"
              onClick={onOpenNotifications}
              sx={{
                color: "text.secondary",
                "& .MuiBadge-badge": { top: 4, right: 4 },
              }}
            >
              <Badge badgeContent={unread} color="error" max={99}>
                <NotificationsIcon fontSize="small" />
              </Badge>
            </IconButton>
            <Box
              component="button"
              type="button"
              onClick={(event) => setAccountMenu((open) => (open ? null : event.currentTarget))}
              aria-haspopup="menu"
              aria-expanded={!!accountMenu}
              sx={{
                all: "unset",
                display: "flex",
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 0.5,
                cursor: "pointer",
                borderRadius: 1,
                transition: "background-color 120ms ease",
                "&:hover": { bgcolor: "action.hover" },
                "&:focus-visible": {
                  outline: "2px solid",
                  outlineColor: "primary.main",
                  outlineOffset: 2,
                },
              }}
            >
              <Avatar
                sx={{
                  width: 28,
                  height: 28,
                  fontSize: 12,
                  fontWeight: 700,
                  bgcolor: "action.hover",
                  color: "text.primary",
                }}
              >
                {user.name.slice(0, 1).toUpperCase()}
              </Avatar>
              <Typography variant="body2" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
                {user.name}
              </Typography>
            </Box>
            <Menu
              anchorEl={accountMenu}
              open={!!accountMenu}
              onClose={() => setAccountMenu(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
              slotProps={{ paper: { sx: { minWidth: 220 } } }}
            >
              {mode && (["system", "light", "dark"] as const).map((value) => (
                <MenuItem
                  key={value}
                  selected={mode === value}
                  onClick={() => {
                    setMode(value);
                    setAccountMenu(null);
                  }}
                >
                  <ListItemText>表示: {modeLabels[value]}</ListItemText>
                </MenuItem>
              ))}
              <Divider sx={{ my: 0.5 }} />
              <MenuItem
                onClick={() => {
                  setAccountMenu(null);
                  onLogout();
                }}
              >
                <ListItemIcon>
                  <LogoutOutlinedIcon fontSize="small" />
                </ListItemIcon>
                ログアウト
              </MenuItem>
            </Menu>
          </Stack>
        </Container>
      </Box>

      <Container
        maxWidth={false}
        sx={{
          px: { xs: 2, md: 4 },
          py: { xs: 3, sm: 3 },
          animation: "ocFadeUp 260ms cubic-bezier(0.22, 1, 0.36, 1) both",
        }}
        key={route.name === "group" ? `group-${route.id}` : route.name}
      >
        <PermissionsProvider groupId={route.name === "group" ? route.id : null} version={version}>
          {content}
        </PermissionsProvider>
      </Container>

      <NotificationsDrawer
        open={notificationsOpen}
        onClose={onCloseNotifications}
        onChanged={onUnreadChange}
        version={version}
      />
    </>
  );
}
