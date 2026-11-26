import AddIcon from "@mui/icons-material/Add";
import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState, type FormEvent } from "react";
import type { SessionUser } from "../shared/tasks";
import { api, ApiError } from "./api";
import { useConfirm } from "./confirm";

/**
 * ヘッダーの組織セレクタ。複数組織に参加している人にだけ出す
 * (1 組織のユーザーは今の見た目のまま)。
 */
export function OrgSwitcher({
  user,
  onSwitchOrg,
  onRefreshUser,
}: {
  user: SessionUser;
  onSwitchOrg: (orgId: string) => Promise<void>;
  onRefreshUser: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const orgs = user.orgs ?? [];
  if (orgs.length <= 1) return null;
  const active = orgs.find((org) => org.id === user.orgId) ?? orgs[0];

  async function activate(orgId: string) {
    if (orgId === user.orgId) return;
    setBusy(true);
    setAnchor(null);
    try {
      await onSwitchOrg(orgId);
    } finally {
      setBusy(false);
    }
  }

  async function join(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const joined = await api<{ org: { id: string; name: string } }>("/orgs/join", {
        method: "POST",
        body: JSON.stringify({ inviteCode: code.trim() }),
      });
      setJoinOpen(false);
      setCode("");
      await onRefreshUser();
      const accepted = await confirm({
        title: "組織に参加しました",
        message: `${joined.org.name} に参加しました。この組織に切り替えますか？`,
        confirmLabel: "切り替える",
      });
      if (accepted) await onSwitchOrg(joined.org.id);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "invalid_code") {
        setError("招待コードが見つかりません。");
      } else if (cause instanceof ApiError && cause.code === "already_member") {
        setError("すでにこの組織に参加しています。");
      } else {
        setError("参加できませんでした。");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Box sx={{ display: "flex", ml: 0.5 }}>
        <Button
          size="small"
          color="inherit"
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          aria-label="組織を切り替える"
          onClick={(event) => setAnchor((open) => (open ? null : event.currentTarget))}
          disabled={busy}
          startIcon={
            <Avatar
              sx={{
                width: 22,
                height: 22,
                fontSize: 11,
                fontWeight: 700,
                bgcolor: "action.hover",
                color: "text.primary",
              }}
            >
              {active?.name.slice(0, 1)}
            </Avatar>
          }
          endIcon={<ExpandMoreIcon fontSize="small" />}
          sx={{ color: "text.primary", textTransform: "none", minWidth: 0 }}
        >
          <Typography variant="body2" sx={{ maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {active?.name ?? "組織"}
          </Typography>
        </Button>
      </Box>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{ paper: { sx: { minWidth: 260 } } }}
      >
        {orgs.map((org) => (
          <MenuItem
            key={org.id}
            selected={org.id === user.orgId}
            onClick={() => void activate(org.id)}
            sx={{ alignItems: "flex-start", gap: 0.5 }}
          >
            <ListItemIcon sx={{ minWidth: 28, mt: 0.25 }}>
              {org.id === user.orgId ? <CheckIcon fontSize="small" /> : null}
            </ListItemIcon>
            <ListItemText
              primary={org.name}
              secondary={
                org.status === "active"
                  ? org.roleName
                  : org.status === "pending"
                    ? "参加申請中 (承認待ち)"
                    : "停止中"
              }
              slotProps={{
                primary: { variant: "body2", sx: { fontWeight: org.id === user.orgId ? 700 : 400 } },
                secondary: { variant: "caption", color: "text.secondary" },
              }}
            />
          </MenuItem>
        ))}
        <Divider sx={{ my: 0.5 }} />
        <MenuItem
          onClick={() => {
            setAnchor(null);
            setError(null);
            setJoinOpen(true);
          }}
        >
          <ListItemIcon sx={{ minWidth: 28 }}>
            <AddIcon fontSize="small" />
          </ListItemIcon>
          別の組織に参加
        </MenuItem>
      </Menu>

      <Dialog open={joinOpen} onClose={() => setJoinOpen(false)} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={(event) => void join(event)}>
          <DialogTitle sx={{ fontWeight: 700 }}>別の組織に参加</DialogTitle>
          <DialogContent>
            <Stack spacing={1.5}>
              {error && <Alert severity="error">{error}</Alert>}
              <Typography variant="body2" color="text.secondary">
                参加は今の組織を捨てずに追加します。Admin の承認後に切り替えられます。
              </Typography>
              <TextField
                autoFocus
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="招待コード"
                size="small"
                fullWidth
                slotProps={{
                  htmlInput: {
                    maxLength: 20,
                    "aria-label": "招待コード",
                    style: { letterSpacing: "0.15em", fontFamily: "monospace" },
                  },
                }}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setJoinOpen(false)} sx={{ color: "text.secondary" }}>
              キャンセル
            </Button>
            <Button type="submit" variant="contained" disabled={busy || code.trim().length === 0}>
              参加
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}
