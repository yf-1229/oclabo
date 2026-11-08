import CloseIcon from "@mui/icons-material/Close";
import DoneAllIcon from "@mui/icons-material/DoneAll";
import {
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import type { Notification } from "../shared/domain";
import { api } from "./api";
import { Empty } from "./PageHeader";

const typeLabels: Record<string, string> = {
  task_assigned: "担当に設定されました",
  task_due: "期限が今日です",
  task_due_changed: "期限が変更されました",
  task_overdue: "期限を過ぎています",
  news_posted: "お知らせが投稿されました",
};

export function NotificationsDrawer({
  open,
  onClose,
  onChanged,
  version,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  version: number;
}) {
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ notifications: Notification[] }>("/notifications");
      setItems(data.notifications);
      onChanged();
    } catch {
      setError("通知を取得できませんでした");
    }
  }, [onChanged]);

  useEffect(() => {
    if (open) void load();
  }, [open, load, version]);

  async function markRead(id: string) {
    await api(`/notifications/${id}/read`, { method: "POST" });
    await load();
  }

  async function markAll() {
    await api("/notifications/read-all", { method: "POST" });
    await load();
  }

  return (
    <Drawer anchor="right" open={open} onClose={onClose}>
      <Box sx={{ width: { xs: "100vw", sm: 380 }, p: 2 }}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}>
          <Typography sx={{ fontSize: 17, fontWeight: 700 }}>通知</Typography>
          <Stack direction="row" spacing={0.5}>
            <Button size="small" startIcon={<DoneAllIcon />} onClick={() => void markAll()}>
              すべて既読
            </Button>
            <IconButton size="small" onClick={onClose} aria-label="閉じる">
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Stack>
        <Divider />
        {error && (
          <Typography variant="body2" color="error" sx={{ py: 2 }}>
            {error}
          </Typography>
        )}
        <Stack spacing={0} sx={{ py: 0 }}>
          {items.map((item) => {
            const title = (item.payload as { title?: string }).title;
            return (
              <Box
                key={item.id}
                sx={{
                  p: 1.25,
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  bgcolor: item.readAt ? "transparent" : "action.hover",
                }}
              >
                <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>
                    {typeLabels[item.type] ?? item.type}
                  </Typography>
                  {!item.readAt && <Chip size="small" label="新規" sx={{ height: 18, fontSize: 10 }} />}
                </Stack>
                {title && (
                  <Typography variant="body2" color="text.secondary">
                    {title}
                  </Typography>
                )}
                <Stack direction="row" sx={{ justifyContent: "space-between", mt: 0.5 }}>
                  <Typography variant="caption" color="text.secondary">
                    {new Date(item.createdAt).toLocaleString("ja-JP")}
                  </Typography>
                  {!item.readAt && (
                    <Button size="small" onClick={() => void markRead(item.id)} sx={{ minWidth: 0 }}>
                      既読
                    </Button>
                  )}
                </Stack>
              </Box>
            );
          })}
          {items.length === 0 && <Empty>通知はありません</Empty>}
        </Stack>
      </Box>
    </Drawer>
  );
}
