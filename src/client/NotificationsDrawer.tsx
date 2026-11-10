import CloseIcon from "@mui/icons-material/Close";
import DoneAllIcon from "@mui/icons-material/DoneAll";
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  Divider,
  Drawer,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import type { Notification } from "../shared/domain";
import type { Task } from "../shared/tasks";
import { api, cacheGet } from "./api";
import { ListSkeleton } from "./Loading";
import { Empty } from "./PageHeader";
import { navigate } from "./router";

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
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    const cached = cacheGet<{ notifications: Notification[] }>("/notifications");
    if (cached) {
      setItems(cached.notifications);
      setError(null);
      setLoading(false);
    }
    try {
      const data = await api<{ notifications: Notification[] }>("/notifications");
      setItems(data.notifications);
      onChanged();
    } catch {
      setError("通知を取得できませんでした");
    } finally {
      setLoading(false);
    }
  }, [onChanged]);

  useEffect(() => {
    if (open) {
      setLoading(true);
      void load();
    }
  }, [open, load, version]);

  async function markRead(id: string) {
    await api(`/notifications/${id}/read`, { method: "POST" });
    await load();
  }

  async function markAll() {
    await api("/notifications/read-all", { method: "POST" });
    await load();
  }

  async function openNotification(item: Notification) {
    const payload = item.payload as { taskId?: string; groupId?: string | null };
    if (!item.readAt) {
      // 移動を待たせない。失敗しても移動は続ける。
      void markRead(item.id).catch(() => undefined);
    }
    onClose();
    if (!payload.taskId) {
      navigate("/home");
      return;
    }
    let groupId = payload.groupId ?? null;
    if (!groupId) {
      try {
        const data = await api<{ tasks: Task[] }>("/tasks");
        groupId = data.tasks.find((task) => task.id === payload.taskId)?.groupId ?? null;
      } catch {
        // 補完できなければホームへ
      }
    }
    navigate(
      groupId
        ? `/groups/${groupId}?task=${encodeURIComponent(payload.taskId)}`
        : "/home",
    );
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
          {loading && (
            <Box sx={{ p: 1.25 }}>
              <ListSkeleton count={4} height={56} />
            </Box>
          )}
          {!loading &&
            items.map((item) => {
            const title = (item.payload as { title?: string }).title;
            return (
              <ButtonBase
                key={item.id}
                onClick={() => void openNotification(item)}
                sx={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  p: 1.25,
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  borderRadius: 0,
                  bgcolor: item.readAt ? "transparent" : "action.hover",
                  "&:hover": { bgcolor: "action.hover" },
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
                </Stack>
              </ButtonBase>
            );
          })}
          {!loading && items.length === 0 && <Empty>通知はありません</Empty>}
        </Stack>
      </Box>
    </Drawer>
  );
}
