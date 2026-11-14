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
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { SessionUser } from "../shared/tasks";
import { api, ApiError, clearCache } from "./api";
import { authClient } from "./auth-client";
import { AuthPage } from "./AuthPage";
import { GroupView } from "./GroupView";
import { HomeHub } from "./HomeHub";
import { HomePage } from "./HomePage";
import { Loading, LoadingBar } from "./Loading";
import { LegalPage } from "./LegalPage";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { PermissionsProvider } from "./permissions";
import { PreviewPage } from "./PreviewPage";
import { navigate, parseRoute, usePathname } from "./router";
import { StatusPage } from "./StatusPage";
import { Sunameri } from "./Sunameri";
import { useRealtime } from "./useRealtime";

type State =
  | { kind: "loading" }
  | { kind: "anon" }
  | { kind: "error" }
  | { kind: "user"; user: SessionUser };

export function App() {
  const pathname = usePathname();
  const route = parseRoute(pathname);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [version, setVersion] = useState(0);
  const [unread, setUnread] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const { user } = await api<{ user: SessionUser }>("/me");
      setState({ kind: "user", user });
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
  const isGuest = user?.role === "guest";
  const authenticated = !!user && !isGuest && user.emailVerified && user.status === "active";

  useEffect(() => {
    if (authenticated) void refreshUnread();
  }, [authenticated, refreshUnread, version]);

  useRealtime(() => setVersion((value) => value + 1), authenticated);

  // 承認済みのゲストは /preview 以外を表示できない。未承認は待機画面のまま。
  useEffect(() => {
    if (
      state.kind === "user" &&
      state.user.role === "guest" &&
      state.user.status === "active" &&
      route.name !== "preview"
    ) {
      navigate("/preview");
    }
  }, [state, route.name]);

  // 未ログインは概要とプレビュー以外にアクセスできない。/home などは /login へ。
  useEffect(() => {
    if (state.kind === "anon" && route.name !== "home" && route.name !== "preview" && route.name !== "terms" && route.name !== "privacy" && route.name !== "licenses" && route.name !== "login") {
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
    if (route.name === "home") return <HomePage authenticated={false} />;
    if (route.name === "preview") return <PreviewPage />;
    if (route.name === "terms") return <LegalPage doc="terms" />;
    if (route.name === "privacy") return <LegalPage doc="privacy" />;
    if (route.name === "licenses") return <LegalPage doc="licenses" />;
    return <AuthPage onAuthenticated={load} />;
  }

  const currentUser = state.user;
  if (!currentUser.emailVerified || currentUser.status !== "active") {
    return <StatusPage user={currentUser} onLogout={logout} onRefresh={load} />;
  }

  if (isGuest) {
    return <PreviewPage onLogout={logout} />;
  }

  // ログイン状態に関係なく、規約・ポリシー・ライセンスは専用ページで表示する。
  if (route.name === "terms" || route.name === "privacy" || route.name === "licenses") {
    return <LegalPage doc={route.name} />;
  }

  return (
    <AppShell
      user={currentUser}
      route={route}
      version={version}
      unread={unread}
      notificationsOpen={notificationsOpen}
      onOpenNotifications={() => setNotificationsOpen(true)}
      onCloseNotifications={() => setNotificationsOpen(false)}
      onChanged={() => setVersion((value) => value + 1)}
      onUnreadChange={() => void refreshUnread()}
      onUserChanged={(next) => setState({ kind: "user", user: next })}
      onLogout={logout}
    />
  );
}

function AppShell({
  user,
  route,
  version,
  unread,
  notificationsOpen,
  onOpenNotifications,
  onCloseNotifications,
  onChanged,
  onUnreadChange,
  onUserChanged,
  onLogout,
}: {
  user: SessionUser;
  route: ReturnType<typeof parseRoute>;
  version: number;
  unread: number;
  notificationsOpen: boolean;
  onOpenNotifications: () => void;
  onCloseNotifications: () => void;
  onChanged: () => void;
  onUnreadChange: () => void;
  onUserChanged: (user: SessionUser) => void;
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
      content = <HomeHub user={user} version={version} onUserChanged={onUserChanged} />;
  }

  return (
    <>
      <Box
        component="header"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          bgcolor: "background.paper",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <LoadingBar />
        <Container maxWidth={false} sx={{ px: { xs: 2, md: 4 } }}>
          <Stack direction="row" sx={{ height: 56, alignItems: "stretch", gap: 0 }}>
            <Typography
              component="button"
              type="button"
              onClick={() => navigate("/home")}
              sx={{
                all: "unset",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                pr: 2,
                borderRight: "1px solid",
                borderColor: "divider",
                fontSize: 18,
                fontWeight: 800,
                letterSpacing: "-0.04em",
                color: "text.primary",
              }}
            >
              oclabo
            </Typography>
            <Box sx={{ display: "flex", alignItems: "center", pl: 1.5 }}>
              <Sunameri />
            </Box>
            <Box sx={{ flexGrow: 1 }} />
            <HeaderCell>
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
            </HeaderCell>
            <Box
              sx={{
                display: "flex",
                alignItems: "stretch",
                borderLeft: "1px solid",
                borderColor: "divider",
              }}
            >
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
                  height: "100%",
                  px: 1.5,
                  cursor: "pointer",
                  "&:hover": { bgcolor: "action.hover" },
                  "&:focus-visible": {
                    outline: "2px solid",
                    outlineColor: "primary.main",
                    outlineOffset: -2,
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
            </Box>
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

/** ヘッダーの区画。縦罫線はヘッダー下辺の横罫線で止まる。 */
function HeaderCell({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        pl: 1.5,
        pr: 1,
        borderLeft: "1px solid",
        borderColor: "divider",
      }}
    >
      {children}
    </Box>
  );
}
