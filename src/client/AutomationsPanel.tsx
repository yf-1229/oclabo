import AddIcon from "@mui/icons-material/Add";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import {
  AUTOMATION_TRIGGER_TYPES,
  TRIGGER_LABELS,
  actionLabel,
  conditionsLabel,
  triggerLabel,
  type AutomationAction,
  type AutomationConditions,
  type AutomationRule,
  type AutomationTrigger,
} from "../shared/automation";
import type { MemberSummary } from "../shared/domain";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type Priority,
  type TaskStatus,
} from "../shared/tasks";
import { api } from "./api";
import { useConfirm } from "./confirm";

/** 設定タブに置く、タスク自動化ルールの一覧と追加。 */
export function AutomationsPanel({ groupId, version }: { groupId: string; version: number }) {
  const confirmDialog = useConfirm();
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ruleData, memberData] = await Promise.all([
        api<{ rules: AutomationRule[] }>(`/automations?groupId=${encodeURIComponent(groupId)}`),
        api<{ members: MemberSummary[] }>(`/members?groupId=${encodeURIComponent(groupId)}`),
      ]);
      setRules(ruleData.rules);
      setMembers(memberData.members);
      setError(null);
    } catch {
      setError("自動化ルールを取得できませんでした (管理権限が必要です)");
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load, version]);

  const names = Object.fromEntries(members.map((member) => [member.id, member.name]));

  async function toggle(rule: AutomationRule, enabled: boolean) {
    setRules((current) => current.map((item) => (item.id === rule.id ? { ...item, enabled } : item)));
    try {
      await api(`/automations/${rule.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled }),
      });
    } catch {
      setRules((current) => current.map((item) => (item.id === rule.id ? rule : item)));
      setError("更新できませんでした");
    }
  }

  async function remove(rule: AutomationRule) {
    if (
      !(await confirmDialog({
        title: `「${rule.name}」を削除しますか`,
        confirmLabel: "削除",
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await api(`/automations/${rule.id}`, { method: "DELETE" });
      await load();
    } catch {
      setError("削除できませんでした");
    }
  }

  async function move(index: number, delta: number) {
    const target = index + delta;
    const current = rules[index];
    const other = rules[target];
    if (!current || !other) return;
    const next = [...rules];
    next[index] = other;
    next[target] = current;
    setRules(next);
    try {
      await api("/automations/order", {
        method: "PUT",
        body: JSON.stringify({ groupId, ids: next.map((rule) => rule.id) }),
      });
    } catch {
      setRules(rules);
      setError("並べ替えを保存できませんでした");
    }
  }

  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: "flex-start", mb: 1 }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 700 }}>自動化</Typography>
          <Typography variant="body2" color="text.secondary">
            タスクの作成・状態変更に合わせて、優先度・ラベル・担当を自動で設定します。
          </Typography>
        </Box>
        <Button size="small" startIcon={<AddIcon />} onClick={() => setOpen(true)}>
          ルール
        </Button>
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {rules.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          ルールはまだありません。
        </Typography>
      ) : (
        <Stack spacing={1}>
          {rules.map((rule, index) => (
            <Stack
              key={rule.id}
              direction="row"
              spacing={1}
              sx={{ border: "1px solid", borderColor: "divider", px: 1.25, py: 1, alignItems: "center" }}
            >
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{rule.name}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {triggerLabel(rule.trigger)} →{" "}
                  {rule.actions.map((action) => actionLabel(action, names)).join("、")}
                </Typography>
                {conditionsLabel(rule.trigger.conditions, names) && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    条件: {conditionsLabel(rule.trigger.conditions, names)}
                  </Typography>
                )}
              </Box>
              <IconButton
                size="small"
                aria-label="上へ"
                disabled={index === 0}
                onClick={() => void move(index, -1)}
              >
                <ArrowUpwardIcon fontSize="small" />
              </IconButton>
              <IconButton
                size="small"
                aria-label="下へ"
                disabled={index === rules.length - 1}
                onClick={() => void move(index, 1)}
              >
                <ArrowDownwardIcon fontSize="small" />
              </IconButton>
              <Switch
                size="small"
                checked={rule.enabled}
                onChange={(event) => void toggle(rule, event.target.checked)}
                slotProps={{ input: { "aria-label": `${rule.name} を有効にする` } }}
              />
              <IconButton size="small" aria-label="削除" onClick={() => void remove(rule)}>
                <DeleteOutlinedIcon fontSize="small" />
              </IconButton>
            </Stack>
          ))}
        </Stack>
      )}

      <AutomationDialog
        open={open}
        groupId={groupId}
        members={members}
        onClose={() => setOpen(false)}
        onSaved={async () => {
          setOpen(false);
          await load();
        }}
      />
    </Box>
  );
}

function AutomationDialog({
  open,
  groupId,
  members,
  onClose,
  onSaved,
}: {
  open: boolean;
  groupId: string;
  members: MemberSummary[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [triggerType, setTriggerType] = useState<(typeof AUTOMATION_TRIGGER_TYPES)[number]>("task.created");
  const [triggerTo, setTriggerTo] = useState<TaskStatus>("doing");
  const [priority, setPriority] = useState<Priority | "">("");
  const [label, setLabel] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [conditionLabel, setConditionLabel] = useState("");
  const [conditionAssigneeId, setConditionAssigneeId] = useState("");
  const [conditionPriority, setConditionPriority] = useState<Priority | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setTriggerType("task.created");
    setTriggerTo("doing");
    setPriority("");
    setLabel("");
    setAssigneeId("");
    setConditionLabel("");
    setConditionAssigneeId("");
    setConditionPriority("");
    setError(null);
  }, [open]);

  const conditions: AutomationConditions = {
    ...(conditionLabel.trim() ? { label: conditionLabel.trim() } : {}),
    ...(conditionAssigneeId ? { assigneeId: conditionAssigneeId } : {}),
    ...(conditionPriority ? { priority: conditionPriority } : {}),
  };
  const trigger: AutomationTrigger =
    triggerType === "task.created"
      ? { type: "task.created", ...(Object.keys(conditions).length > 0 ? { conditions } : {}) }
      : {
          type: "task.status_changed",
          to: triggerTo,
          ...(Object.keys(conditions).length > 0 ? { conditions } : {}),
        };
  const actions: AutomationAction[] = [
    ...(priority ? [{ type: "set_priority" as const, value: priority }] : []),
    ...(label.trim() ? [{ type: "add_label" as const, value: label.trim() }] : []),
    ...(assigneeId ? [{ type: "assign_user" as const, userId: assigneeId }] : []),
  ];

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api("/automations", {
        method: "POST",
        body: JSON.stringify({
          groupId,
          name,
          enabled: true,
          trigger,
          actions,
        }),
      });
      await onSaved();
    } catch {
      setError("保存できませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 600 }}>自動化ルールを追加</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="ルール名"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            fullWidth
            required
          />
          <TextField
            select
            label="きっかけ"
            value={triggerType}
            onChange={(event) =>
              setTriggerType(event.target.value as (typeof AUTOMATION_TRIGGER_TYPES)[number])
            }
            fullWidth
          >
            {AUTOMATION_TRIGGER_TYPES.map((type) => (
              <MenuItem key={type} value={type}>
                {TRIGGER_LABELS[type]}
              </MenuItem>
            ))}
          </TextField>
          {triggerType === "task.status_changed" && (
            <TextField
              select
              label="変更後の状態"
              value={triggerTo}
              onChange={(event) => setTriggerTo(event.target.value as TaskStatus)}
              fullWidth
            >
              {TASK_STATUSES.map((status) => (
                <MenuItem key={status} value={status}>
                  {TASK_STATUS_LABELS[status]}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            条件 (すべて満たす。空欄は条件なし)
          </Typography>
          <TextField
            label="ラベル"
            value={conditionLabel}
            onChange={(event) => setConditionLabel(event.target.value)}
            fullWidth
            size="small"
            placeholder="条件なし"
          />
          <TextField
            select
            label="担当"
            value={conditionAssigneeId}
            onChange={(event) => setConditionAssigneeId(event.target.value)}
            fullWidth
            size="small"
          >
            <MenuItem value="">条件なし</MenuItem>
            {members.map((member) => (
              <MenuItem key={member.id} value={member.id}>
                {member.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="優先度"
            value={conditionPriority}
            onChange={(event) => setConditionPriority(event.target.value as Priority | "")}
            fullWidth
            size="small"
          >
            <MenuItem value="">条件なし</MenuItem>
            {PRIORITIES.map((value) => (
              <MenuItem key={value} value={value}>
                {PRIORITY_LABELS[value]}
              </MenuItem>
            ))}
          </TextField>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            アクション (1つ以上)
          </Typography>
          <TextField
            select
            label="優先度"
            value={priority}
            onChange={(event) => setPriority(event.target.value as Priority | "")}
            fullWidth
            size="small"
          >
            <MenuItem value="">変更しない</MenuItem>
            {PRIORITIES.map((value) => (
              <MenuItem key={value} value={value}>
                {PRIORITY_LABELS[value]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="追加するラベル"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            fullWidth
            size="small"
          />
          <TextField
            select
            label="追加する担当"
            value={assigneeId}
            onChange={(event) => setAssigneeId(event.target.value)}
            fullWidth
            size="small"
          >
            <MenuItem value="">追加しない</MenuItem>
            {members.map((member) => (
              <MenuItem key={member.id} value={member.id}>
                {member.name}
              </MenuItem>
            ))}
          </TextField>
          <Typography variant="caption" color="text.secondary">
            状態の変更は自動化からは行いません (ループ防止)。
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} sx={{ color: "text.secondary" }}>
          キャンセル
        </Button>
        <Button
          variant="contained"
          disabled={busy || !name.trim() || actions.length === 0}
          onClick={() => void submit()}
        >
          追加
        </Button>
      </DialogActions>
    </Dialog>
  );
}
