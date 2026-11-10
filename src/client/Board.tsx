import AddIcon from "@mui/icons-material/Add";
import ArticleOutlinedIcon from "@mui/icons-material/ArticleOutlined";
import BallotOutlinedIcon from "@mui/icons-material/BallotOutlined";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import CloseIcon from "@mui/icons-material/Close";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import LabelOutlinedIcon from "@mui/icons-material/LabelOutlined";
import LinkOutlinedIcon from "@mui/icons-material/LinkOutlined";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PersonOutlinedIcon from "@mui/icons-material/PersonOutlined";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import TableChartOutlinedIcon from "@mui/icons-material/TableChartOutlined";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  FormControlLabel,
  FormGroup,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Attachment, MemberSummary, Survey } from "../shared/domain";
import { hostOf, isSpreadsheetFile, reorderIds } from "../shared/files";
import { formatBytes, MAX_FILE_BYTES } from "../shared/limits";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  compareDuePriority,
  type Priority,
  type Task,
  type TaskStatus,
} from "../shared/tasks";
import {
  dueDatePart,
  dueTimePart,
  formatDue,
  isOverdue,
  joinDue,
  quickDue,
  weekdayJst,
} from "../shared/time";
import { api } from "./api";
import { describeError } from "./errors";
import { LabelChips, LabelEditor } from "./Labels";
import { LinkFavicon } from "./LinkFavicon";
import { PageHeader } from "./PageHeader";
import { usePermissions } from "./permissions";

const priorityColor: Record<Priority, string> = {
  high: "#B3453A",
  medium: "#B4771E",
  low: "#8E8B7E",
};

const ROLE_LABELS: Record<MemberSummary["role"], string> = {
  owner: "オーナー",
  facilitator: "ファシリテーター",
  member: "メンバー",
};

/** Notion 風の罫線なし入力。ラベルは placeholder で示す。 */
const plainInput = {
  "& .MuiInputLabel-root": { display: "none" },
  "& .MuiOutlinedInput-root": {
    bgcolor: "transparent",
    px: 0,
    "& .MuiOutlinedInput-notchedOutline": { border: "none !important" },
    "&.Mui-focused": { boxShadow: "inset 0 -1px 0 0 var(--mui-palette-primary-main)" },
  },
} as const;

/** 角型の入力。 */
const boxedInput = {
  "& .MuiInputLabel-root": { display: "none" },
  "& .MuiOutlinedInput-root": {
    borderRadius: 0,
    minHeight: 34,
    "& .MuiOutlinedInput-notchedOutline": { borderColor: "divider" },
  },
} as const;

type DialogState =
  | { mode: "create"; status: TaskStatus }
  | { mode: "view"; task: Task }
  | { mode: "edit"; task: Task }
  | null;

type LinkDialogState = { mode: "create" } | { mode: "edit"; file: Attachment } | null;

export function Board({
  version,
  groupId,
  groupName,
  currentUserId,
  onOpenFile,
}: {
  version: number;
  groupId?: string | null;
  groupName?: string;
  currentUserId?: string | null;
  onOpenFile: (id: string) => void;
}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [linkDialog, setLinkDialog] = useState<LinkDialogState>(null);
  const [addMenu, setAddMenu] = useState<HTMLElement | null>(null);
  const [surveyDialog, setSurveyDialog] = useState(false);
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [surveyLoading, setSurveyLoading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState(() => window.location.search);
  const { can } = usePermissions();

  const query = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";

  const load = useCallback(async () => {
    try {
      const [taskData, memberData, fileData] = await Promise.all([
        api<{ tasks: Task[] }>(`/tasks${query}`),
        api<{ members: MemberSummary[] }>("/members"),
        api<{ attachments: Attachment[] }>(`/files${query}`),
      ]);
      setTasks(taskData.tasks);
      setMembers(memberData.members);
      setFiles(fileData.attachments);
      setError(null);
    } catch {
      setError("タスクを取得できませんでした");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load, version]);

  // 通知から /groups/:id?task=:taskId で来たとき、そのタスクの詳細を開く。
  useEffect(() => {
    const onPop = () => setSearch(window.location.search);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const taskId = new URLSearchParams(search).get("task");
    if (!taskId || tasks.length === 0) return;
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;
    setDialog({ mode: "view", task });
    window.history.replaceState(null, "", window.location.pathname);
    setSearch("");
  }, [search, tasks]);

  async function move(id: string, status: TaskStatus) {
    await api(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    await load();
  }

  async function reorderFile(id: string, status: TaskStatus, beforeId: string | null) {
    const column = files.filter((file) => file.status === status && file.id !== id).map((file) => file.id);
    const ids = reorderIds(column, id, beforeId);
    await api("/files/order", { method: "PATCH", body: JSON.stringify({ status, ids }) });
    await load();
  }

  async function removeFile(id: string) {
    if (!confirm("このファイルを削除しますか?")) return;
    await api(`/files/${id}`, { method: "DELETE" });
    await load();
  }

  async function createDocument() {
    setError(null);
    setNotice(null);
    try {
      const data = await api<{ attachment: Attachment }>("/files/document", {
        method: "POST",
        body: JSON.stringify({ filename: "無題のドキュメント", bodyMarkdown: "", groupId: groupId ?? null }),
      });
      await load();
      onOpenFile(data.attachment.id);
    } catch {
      setError("文書を作成できませんでした");
    }
  }

  async function remove(id: string) {
    if (!confirm("このタスクを削除しますか?")) return;
    await api(`/tasks/${id}`, { method: "DELETE" });
    await load();
  }

  async function uploadFile(file: File) {
    setError(null);
    setNotice(null);
    if (file.size > MAX_FILE_BYTES) {
      setError(`ファイルの上限は ${formatBytes(MAX_FILE_BYTES)} です`);
      return;
    }
    const form = new FormData();
    form.append("file", file);
    if (groupId) form.append("groupId", groupId);
    try {
      await api("/files", { method: "POST", body: form });
      setNotice(`${file.name} をボードに追加しました`);
      await load();
    } catch (err) {
      setError(describeError(err, "ファイルをアップロードできませんでした"));
    }
  }

  /** 「追加」のアンケート: 要素にある既存アンケートを選び、その結果へのリンクをボードに置く。 */
  async function openSurveyPicker() {
    setAddMenu(null);
    setSurveyDialog(true);
    setSurveyLoading(true);
    try {
      const data = await api<{ surveys: Survey[] }>(
        `/surveys?groupId=${encodeURIComponent(groupId ?? "")}`,
      );
      setSurveys(data.surveys);
    } catch (err) {
      setSurveyDialog(false);
      setError(describeError(err, "アンケートを取得できませんでした"));
    } finally {
      setSurveyLoading(false);
    }
  }

  async function addSurveyToBoard(survey: Survey) {
    setSurveyDialog(false);
    try {
      await api("/files/link", {
        method: "POST",
        body: JSON.stringify({
          title: survey.title,
          url: `${location.origin}/groups/${groupId}?survey=${survey.id}`,
          status: "todo" as TaskStatus,
          labels: ["アンケート"],
          groupId,
        }),
      });
      setNotice(`「${survey.title}」をボードに追加しました`);
      await load();
    } catch (err) {
      setError(describeError(err, "アンケートをボードに追加できませんでした"));
    }
  }

  const names = Object.fromEntries(members.map((member) => [member.id, member.name]));

  const canCreateTask = can("task.create");
  const canUploadFile = can("file.upload");
  const canAddSurvey = canUploadFile && !!groupId;

  const addAction =
    canCreateTask || canUploadFile ? (
      <>
        <input
          ref={fileInput}
          type="file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadFile(file);
            event.target.value = "";
          }}
        />
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={(event) => setAddMenu(event.currentTarget)}
          sx={{ height: 38, px: 2 }}
        >
          追加
        </Button>
        <Menu anchorEl={addMenu} open={!!addMenu} onClose={() => setAddMenu(null)}>
          {canCreateTask && (
            <MenuItem
              onClick={() => {
                setAddMenu(null);
                setDialog({ mode: "create", status: "todo" });
              }}
            >
              <ListItemIcon>
                <TaskAltIcon fontSize="small" />
              </ListItemIcon>
              タスク
            </MenuItem>
          )}
          {canUploadFile && (
            <MenuItem
              onClick={() => {
                setAddMenu(null);
                fileInput.current?.click();
              }}
            >
              <ListItemIcon>
                <CloudUploadOutlinedIcon fontSize="small" />
              </ListItemIcon>
              アップロード
            </MenuItem>
          )}
          {canUploadFile && (
            <MenuItem
              onClick={() => {
                setAddMenu(null);
                void createDocument();
              }}
            >
              <ListItemIcon>
                <ArticleOutlinedIcon fontSize="small" />
              </ListItemIcon>
              文書
            </MenuItem>
          )}
          {canUploadFile && (
            <MenuItem
              onClick={() => {
                setAddMenu(null);
                setLinkDialog({ mode: "create" });
              }}
            >
              <ListItemIcon>
                <LinkOutlinedIcon fontSize="small" />
              </ListItemIcon>
              リンク
            </MenuItem>
          )}
          {canAddSurvey && (
            <MenuItem
              onClick={() => {
                setAddMenu(null);
                void openSurveyPicker();
              }}
            >
              <ListItemIcon>
                <BallotOutlinedIcon fontSize="small" />
              </ListItemIcon>
              アンケート
            </MenuItem>
          )}
        </Menu>
      </>
    ) : null;

  return (
    <Box>
      {groupName ? (
        <Stack direction="row" sx={{ justifyContent: "flex-end", mb: 1.5 }}>
          {addAction}
        </Stack>
      ) : (
        <PageHeader title="ボード" description="期限と優先度でタスクを整理します" action={addAction} />
      )}

      {notice && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {loading ? (
        <Typography color="text.secondary">読み込み中...</Typography>
      ) : (
        <Box
          sx={{
            display: "flex",
            gap: 0,
            alignItems: "flex-start",
            overflowX: "auto",
            pb: 2,
            scrollSnapType: { xs: "x mandatory", md: "none" },
          }}
        >
          {TASK_STATUSES.map((status) => (
            <Column
              key={status}
              status={status}
              tasks={tasks.filter((task) => task.status === status)}
              currentUserId={currentUserId}
              files={files.filter((file) => file.status === status)}
              names={names}
              onDrop={move}
              onMove={move}
              onReorderFile={reorderFile}
              onOpenFile={onOpenFile}
              onEditFile={(file) => setLinkDialog({ mode: "edit", file })}
              onDeleteFile={removeFile}
              onOpen={(task) => setDialog({ mode: "view", task })}
              onEdit={(task) => setDialog({ mode: "edit", task })}
              onDelete={remove}
              onAdd={() => setDialog({ mode: "create", status })}
            />
          ))}
        </Box>
      )}

      <TaskDetailDialog
        task={dialog?.mode === "view" ? dialog.task : null}
        assigneeNames={
          dialog?.mode === "view"
            ? dialog.task.assigneeIds.flatMap((id) => names[id] ?? [])
            : []
        }
        onClose={() => setDialog(null)}
        onEdit={(task) => setDialog({ mode: "edit", task })}
      />

      <TaskDialog
        state={dialog}
        members={members}
        groupId={groupId ?? null}
        onClose={() => setDialog(null)}
        onSaved={async () => {
          setDialog(null);
          await load();
        }}
      />

      <LinkDialog
        state={linkDialog}
        groupId={groupId ?? null}
        onClose={() => setLinkDialog(null)}
        onSaved={async () => {
          setLinkDialog(null);
          await load();
        }}
      />

      <SurveyPickerDialog
        open={surveyDialog}
        loading={surveyLoading}
        surveys={surveys}
        onClose={() => setSurveyDialog(false)}
        onSelect={addSurveyToBoard}
      />
    </Box>
  );
}

function Column({
  status,
  tasks,
  files,
  names,
  currentUserId,
  onDrop,
  onMove,
  onReorderFile,
  onOpenFile,
  onEditFile,
  onDeleteFile,
  onOpen,
  onEdit,
  onDelete,
  onAdd,
}: {
  status: TaskStatus;
  tasks: Task[];
  files: Attachment[];
  names: Record<string, string>;
  currentUserId?: string | null;
  onDrop: (id: string, status: TaskStatus) => void;
  onMove: (id: string, status: TaskStatus) => void;
  onReorderFile: (id: string, status: TaskStatus, beforeId: string | null) => void;
  onOpenFile: (id: string) => void;
  onEditFile: (file: Attachment) => void;
  onDeleteFile: (id: string) => void;
  onOpen: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
}) {
  const [over, setOver] = useState(false);
  const [dropBefore, setDropBefore] = useState<string | null>(null);
  const { can } = usePermissions();

  // 自分のタスクを一番上に、残りは期限の日時→優先度の順に並べる。
  const orderedTasks = [...tasks].sort((a, b) => {
    const mineA = !!currentUserId && a.assigneeIds.includes(currentUserId) ? 0 : 1;
    const mineB = !!currentUserId && b.assigneeIds.includes(currentUserId) ? 0 : 1;
    return mineA !== mineB ? mineA - mineB : compareDuePriority(a, b);
  });
  const mineIds = new Set(
    currentUserId ? tasks.filter((task) => task.assigneeIds.includes(currentUserId)).map((task) => task.id) : [],
  );

  return (
    <Box
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
        setDropBefore(null);
      }}
      onDragLeave={() => {
        setOver(false);
        setDropBefore(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const fileId = event.dataTransfer.getData("text/file-id");
        const taskId = event.dataTransfer.getData("text/task-id");
        const beforeId = dropBefore;
        setDropBefore(null);
        if (fileId && can("file.edit")) onReorderFile(fileId, status, beforeId);
        else if (taskId && can("task.edit")) onDrop(taskId, status);
      }}
      sx={{
        flex: { xs: "0 0 85%", sm: "0 0 320px" },
        scrollSnapAlign: "start",
        bgcolor: over ? "action.hover" : "transparent",
        borderRight: "1px solid",
        borderColor: "divider",
        px: 1.5,
        py: 1.5,
        maxHeight: { md: "calc(100dvh - 260px)" },
        display: "flex",
        flexDirection: "column",
        transition: "background-color 120ms",
        "&:last-child": { borderRight: 0 },
      }}
    >
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          justifyContent: "space-between",
          mx: -1.5,
          px: 1.5,
          pb: 1,
          mb: 1.5,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
          {TASK_STATUS_LABELS[status]}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {tasks.length + files.length}
        </Typography>
      </Stack>

      <Stack spacing={1} sx={{ overflowY: "auto", minHeight: 8 }}>
        {orderedTasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            assigneeNames={task.assigneeIds.flatMap((id) => names[id] ?? [])}
            mine={mineIds.has(task.id)}
            onMove={onMove}
            onOpen={onOpen}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
        {files.length > 0 && (
          <Box sx={{ pt: 0.5 }}>
            <Divider sx={{ mb: 1 }} />
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontWeight: 600, px: 0.5, display: "block", mb: 0.75 }}
            >
              ファイル
            </Typography>
            <Stack spacing={1}>
              {files.map((file) => (
                <FileCard
                  key={file.id}
                  file={file}
                  before={dropBefore === file.id}
                  onDragOverCard={() => setDropBefore(file.id)}
                  onOpen={onOpenFile}
                  onEdit={onEditFile}
                  onDelete={onDeleteFile}
                />
              ))}
            </Stack>
          </Box>
        )}
      </Stack>

      {can("task.create") && (
        <Button
          startIcon={<AddIcon sx={{ fontSize: 18 }} />}
          onClick={onAdd}
          sx={{
            mt: 1,
            mx: -1.5,
            justifyContent: "flex-start",
            color: "text.secondary",
            fontSize: 13,
            fontWeight: 500,
            border: 0,
            borderTop: "1px solid",
            borderColor: "divider",
            px: 1.5,
            "&:hover": { bgcolor: "action.hover", borderColor: "divider" },
          }}
        >
          タスクを追加
        </Button>
      )}
    </Box>
  );
}

function FileCard({
  file,
  before,
  onDragOverCard,
  onOpen,
  onEdit,
  onDelete,
}: {
  file: Attachment;
  before: boolean;
  onDragOverCard: () => void;
  onOpen: (id: string) => void;
  onEdit: (file: Attachment) => void;
  onDelete: (id: string) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const { can } = usePermissions();
  const canEdit = can("file.edit");
  const canDelete = can("file.delete");
  const isLink = file.url !== null;
  const spreadsheet = isSpreadsheetFile(file.filename, file.contentType);

  function open() {
    if (file.url) {
      window.open(file.url, "_blank", "noopener,noreferrer");
      return;
    }
    onOpen(file.id);
  }

  const Icon = spreadsheet
    ? TableChartOutlinedIcon
    : file.editable
      ? ArticleOutlinedIcon
      : InsertDriveFileOutlinedIcon;

  return (
    <Card
      draggable={canEdit}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, [role='menuitem']")) return;
        open();
      }}
      onDragStart={(event) => {
        setDragging(true);
        event.dataTransfer.setData("text/file-id", file.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => setDragging(false)}
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDragOverCard();
      }}
      sx={{
        p: 1.25,
        cursor: canEdit ? "grab" : "pointer",
        opacity: dragging ? 0.4 : 1,
        transition: "background-color 120ms, opacity 120ms, outline-color 120ms",
        outline: before ? "2px solid" : "none",
        outlineColor: "primary.main",
        outlineOffset: -1,
        "&:hover": { bgcolor: "action.hover" },
        "&:active": { cursor: canEdit ? "grabbing" : "pointer" },
      }}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
        {isLink ? (
          <Box sx={{ mt: "2px", display: "inline-flex" }}>
            <LinkFavicon url={file.url ?? ""} size={18} />
          </Box>
        ) : (
          <Icon fontSize="small" sx={{ color: "text.secondary", mt: "2px" }} />
        )}
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 14, lineHeight: 1.45, wordBreak: "break-word" }}>
            {file.filename}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block", mt: 0.5 }}>
            {isLink
              ? hostOf(file.url ?? "")
              : spreadsheet
                ? "表"
                : file.editable
                  ? "Markdown"
                  : "添付"}
          </Typography>
          {file.labels.length > 0 && (
            <Box sx={{ mt: 0.75 }}>
              <LabelChips labels={file.labels} />
            </Box>
          )}
        </Box>
        {isLink && (canEdit || canDelete) && (
          <IconButton
            size="small"
            aria-label="リンクメニュー"
            onClick={(event) => setAnchor(event.currentTarget)}
            sx={{ mt: -0.5, mr: -0.5, color: "text.secondary" }}
          >
            <MoreHorizIcon fontSize="small" />
          </IconButton>
        )}
      </Stack>

      {isLink && (
        <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
          {canEdit && (
            <MenuItem
              onClick={() => {
                setAnchor(null);
                onEdit(file);
              }}
            >
              <ListItemIcon>
                <EditOutlinedIcon fontSize="small" />
              </ListItemIcon>
              編集
            </MenuItem>
          )}
          {canDelete && (
            <MenuItem
              onClick={() => {
                setAnchor(null);
                onDelete(file.id);
              }}
            >
              <ListItemIcon>
                <DeleteOutlinedIcon fontSize="small" />
              </ListItemIcon>
              削除
            </MenuItem>
          )}
        </Menu>
      )}
    </Card>
  );
}

function LinkDialog({
  state,
  groupId,
  onClose,
  onSaved,
}: {
  state: LinkDialogState;
  groupId: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [labels, setLabels] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state) return;
    setError(null);
    if (state.mode === "edit") {
      setTitle(state.file.filename);
      setUrl(state.file.url ?? "");
      setStatus(state.file.status);
      setLabels(state.file.labels);
    } else {
      setTitle("");
      setUrl("");
      setStatus("todo");
      setLabels([]);
    }
  }, [state]);

  const preview = url.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!state) return;
    try {
      if (state.mode === "create") {
        await api("/files/link", {
          method: "POST",
          body: JSON.stringify({ title: title || preview, url, status, labels, groupId }),
        });
      } else {
        await api(`/files/${state.file.id}`, {
          method: "PATCH",
          body: JSON.stringify({ filename: title, url, status, labels }),
        });
      }
      await onSaved();
    } catch (err) {
      setError(describeError(err, "保存できませんでした。URL を確認してください。"));
    }
  }

  return (
    <Dialog open={!!state} onClose={onClose} fullWidth maxWidth="sm">
      <Box
        sx={{
          px: 3,
          pt: 3,
          pb: 1.5,
          display: "flex",
          alignItems: "center",
          gap: 2,
        }}
      >
        {preview ? (
          <Box
            sx={{
              width: 44,
              height: 44,
              border: "1px solid",
              borderColor: "divider",
              bgcolor: "action.hover",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            <LinkFavicon url={preview} size={24} />
          </Box>
        ) : (
          <Box
            sx={{
              width: 44,
              height: 44,
              border: "1px solid",
              borderColor: "divider",
              bgcolor: "action.hover",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              color: "text.secondary",
            }}
          >
            <LinkOutlinedIcon />
          </Box>
        )}
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 17, fontWeight: 700 }}>
            {state?.mode === "edit" ? "リンクを編集" : "リンクを追加"}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
            {preview ? hostOf(preview) : "ボードに URL をピン留めします"}
          </Typography>
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <IconButton size="small" aria-label="閉じる" onClick={onClose} sx={{ color: "text.secondary" }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box component="form" onSubmit={submit}>
        <DialogContent sx={{ pt: 0 }}>
          <Stack spacing={2.5}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="URL"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                if (!state || state.mode === "create") {
                  try {
                    const next = new URL(event.target.value);
                    if (!title || title === hostOf(url)) {
                      setTitle(hostOf(next.href));
                    }
                  } catch {
                    // 入力途中は無視する
                  }
                }
              }}
              placeholder="https://example.com"
              autoFocus
              required
              fullWidth
            />
            <TextField
              label="タイトル"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={preview ? hostOf(preview) : "表示名"}
              fullWidth
            />
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 600, display: "block", mb: 1 }}
              >
                ステータス
              </Typography>
              <Stack direction="row" spacing={1}>
                {TASK_STATUSES.map((value) => (
                  <Button
                    key={value}
                    size="small"
                    variant={status === value ? "contained" : "outlined"}
                    onClick={() => setStatus(value)}
                    sx={{ flexGrow: 1, borderColor: "divider" }}
                  >
                    {TASK_STATUS_LABELS[value]}
                  </Button>
                ))}
              </Stack>
            </Box>
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 600, display: "block", mb: 1 }}
              >
                ラベル
              </Typography>
              <LabelEditor
                value={labels}
                onChange={setLabels}
                suggestText={() => `${title} ${preview}`}
              />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose} sx={{ color: "text.secondary" }}>
            キャンセル
          </Button>
          <Button type="submit" variant="contained" startIcon={<OpenInNewIcon />} disabled={!url.trim()}>
            {state?.mode === "edit" ? "保存" : "追加"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

/** 「追加」のアンケート: 要素にある既存アンケートから選んでボードに置く。 */
function SurveyPickerDialog({
  open,
  loading,
  surveys,
  onClose,
  onSelect,
}: {
  open: boolean;
  loading: boolean;
  surveys: Survey[];
  onClose: () => void;
  onSelect: (survey: Survey) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Stack direction="row" sx={{ alignItems: "center", px: 3, pt: 2.5, gap: 1 }}>
        <Typography sx={{ fontSize: 17, fontWeight: 700, flexGrow: 1 }}>
          アンケートを選択
        </Typography>
        <IconButton size="small" aria-label="閉じる" onClick={onClose} sx={{ color: "text.secondary" }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Stack>
      <DialogContent sx={{ px: 3, pt: 1.5, pb: 1 }}>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
          選ぶと、そのアンケート結果へのリンクがボードに追加されます。
        </Typography>
        <Stack spacing={1}>
          {surveys.map((survey) => (
            <Card
              key={survey.id}
              onClick={() => onSelect(survey)}
              sx={{
                p: 1.5,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <BallotOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} />
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600, wordBreak: "break-word" }}>
                  {survey.title}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
                  {survey.rowCount}行・{survey.columns.length}列・{survey.fileName}
                </Typography>
              </Box>
            </Card>
          ))}
          {surveys.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
              {loading ? "読み込み中..." : "アンケートがありません。「要素」タブからCSVをアップロードできます。"}
            </Typography>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

function TaskCard({
  task,
  assigneeNames,
  mine,
  onMove,
  onOpen,
  onEdit,
  onDelete,
}: {
  task: Task;
  assigneeNames: string[];
  mine?: boolean;
  onMove: (id: string, status: TaskStatus) => void;
  onOpen: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (id: string) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const { can } = usePermissions();
  const canEdit = can("task.edit");
  const canDelete = can("task.delete");
  const overdue = isOverdue(task.dueDate) && task.status !== "done";

  return (
    <Card
      draggable={canEdit}
      title="クリックで詳細"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, [role='menuitem']")) return;
        onOpen(task);
      }}
      onDragStart={(event) => {
        setDragging(true);
        event.dataTransfer.setData("text/task-id", task.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => setDragging(false)}
      sx={{
        p: 1.25,
        cursor: canEdit ? "grab" : "pointer",
        opacity: dragging ? 0.4 : 1,
        transition: "background-color 120ms, opacity 120ms",
        "&:hover": { bgcolor: "action.hover" },
        "&:active": { cursor: canEdit ? "grabbing" : "pointer" },
        ...(mine && {
          bgcolor: "action.selected",
          border: "1px solid",
          borderColor: "primary.main",
          "&:hover": { bgcolor: "action.selected" },
        }),
      }}
    >
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "flex-start" }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 14, lineHeight: 1.45, wordBreak: "break-word" }}>
            {task.title}
          </Typography>
          <Stack
            direction="row"
            sx={{ mt: 1, alignItems: "center", flexWrap: "wrap", columnGap: 1.5, rowGap: 0.5 }}
          >
            <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.6 }}>
              <Box
                sx={{
                  width: 8,
                  height: 8,
                  bgcolor: priorityColor[task.priority],
                }}
              />
              <Typography variant="caption" color="text.secondary">
                {PRIORITY_LABELS[task.priority]}
              </Typography>
            </Box>
            {task.dueDate && (
              <Typography
                variant="caption"
                sx={{
                  color: overdue ? "error.main" : "text.secondary",
                  fontWeight: overdue ? 600 : 400,
                }}
              >
                {formatDue(task.dueDate)}
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary">
              {assigneeNames.join("、") || "未割当"}
            </Typography>
          </Stack>
          {task.labels.length > 0 && (
            <Box sx={{ mt: 0.75 }}>
              <LabelChips labels={task.labels} />
            </Box>
          )}
        </Box>
        {(canEdit || canDelete) && (
          <IconButton
            size="small"
            aria-label="タスクメニュー"
            onClick={(event) => setAnchor(event.currentTarget)}
            sx={{ mt: -0.5, mr: -0.5, color: "text.secondary" }}
          >
            <MoreHorizIcon fontSize="small" />
          </IconButton>
        )}
      </Stack>

      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {canEdit && (
          <MenuItem
            onClick={() => {
              setAnchor(null);
              onEdit(task);
            }}
          >
            <ListItemIcon>
              <EditOutlinedIcon fontSize="small" />
            </ListItemIcon>
            編集
          </MenuItem>
        )}
        {canEdit &&
          TASK_STATUSES.map((status) => (
            <MenuItem
              key={status}
              disabled={status === task.status}
              onClick={() => {
                setAnchor(null);
                onMove(task.id, status);
              }}
            >
              <ListItemIcon>
                <CheckCircleOutlinedIcon fontSize="small" />
              </ListItemIcon>
              「{TASK_STATUS_LABELS[status]}」へ移動
            </MenuItem>
          ))}
        {canDelete && (
          <MenuItem
            sx={{ color: "error.main" }}
            onClick={() => {
              setAnchor(null);
              onDelete(task.id);
            }}
          >
            <ListItemIcon>
              <DeleteOutlinedIcon fontSize="small" sx={{ color: "error.main" }} />
            </ListItemIcon>
            削除
          </MenuItem>
        )}
      </Menu>
    </Card>
  );
}

function TaskDetailDialog({
  task,
  assigneeNames,
  onClose,
  onEdit,
}: {
  task: Task | null;
  assigneeNames: string[];
  onClose: () => void;
  onEdit: (task: Task) => void;
}) {
  const { can } = usePermissions();
  return (
    <Dialog open={!!task} onClose={onClose} fullWidth maxWidth="sm">
      <Stack direction="row" sx={{ alignItems: "flex-start", px: 3, pt: 2.5, gap: 1 }}>
        <Typography sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.35, flexGrow: 1 }}>
          {task?.title}
        </Typography>
        <IconButton
          size="small"
          aria-label="閉じる"
          onClick={onClose}
          sx={{ color: "text.secondary", mt: -0.5, mr: -0.5 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Stack>
      <DialogContent sx={{ pt: 1.5 }}>
        <Stack spacing={2}>
          <Typography
            variant="body2"
            color={task?.description ? "text.primary" : "text.secondary"}
            sx={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}
          >
            {task?.description || "詳細はありません"}
          </Typography>
          {task && task.labels.length > 0 && <LabelChips labels={task.labels} />}
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
            {task && (
              <Chip
                size="small"
                icon={<CheckCircleOutlinedIcon />}
                label={TASK_STATUS_LABELS[task.status]}
              />
            )}
            {task && (
              <Chip
                size="small"
                icon={
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      bgcolor: priorityColor[task.priority],
                      ml: 1,
                    }}
                  />
                }
                label={PRIORITY_LABELS[task.priority]}
              />
            )}
            {task?.dueDate && (
              <Chip size="small" icon={<CalendarTodayIcon />} label={formatDue(task.dueDate)} />
            )}
            <Chip
              size="small"
              icon={<PersonOutlinedIcon />}
              label={assigneeNames.join("、") || "未割当"}
            />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} sx={{ color: "text.secondary" }}>
          閉じる
        </Button>
        {task && can("task.edit") && (
          <Button
            variant="contained"
            startIcon={<EditOutlinedIcon />}
            onClick={() => onEdit(task)}
          >
            編集
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/** Todoist 風のタスク追加・編集。タイトル→詳細→属性の順に上から積む。 */
function TaskDialog({
  state,
  members,
  groupId,
  onClose,
  onSaved,
}: {
  state: DialogState;
  members: MemberSummary[];
  groupId: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const editing = state?.mode === "edit" ? state.task : null;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [dueDate, setDueDate] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [candidates, setCandidates] = useState<MemberSummary[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(true);
  const [fallbackCandidates, setFallbackCandidates] = useState(false);
  const [labels, setLabels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state || state.mode === "view") return;
    const task = state.mode === "edit" ? state.task : null;
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setPriority(task?.priority ?? "medium");
    setStatus(task?.status ?? (state.mode === "create" ? state.status : "todo"));
    setDueDate(task?.dueDate ?? "");
    setAssigneeIds(task?.assigneeIds ?? []);
    setLabels(task?.labels ?? []);
    setError(null);
  }, [state]);

  useEffect(() => {
    if (!state || state.mode === "view") return;
    let cancelled = false;
    setCandidates([]);
    setLoadingCandidates(true);
    setFallbackCandidates(false);
    api<{ members: MemberSummary[] }>(
      `/members${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ""}`,
    )
      .then((data) => {
        if (!cancelled) setCandidates(data.members);
      })
      .catch(() => {
        if (cancelled) return;
        // グループの取得に失敗したらボードのメンバー一覧で代替する
        setCandidates(members);
        setFallbackCandidates(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingCandidates(false);
      });
    return () => {
      cancelled = true;
    };
    // members は失敗時のフォールバック専用。再取得で一覧を巻き戻さないよう依存に含めない。
  }, [state, groupId]);

  function setQuickDue(kind: "today" | "tomorrow" | "weekend" | "nextweek" | "none") {
    if (kind === "none") {
      setDueDate("");
      return;
    }
    setDueDate(joinDue(quickDue(kind), dueTimePart(dueDate)));
  }

  function selectRole(role: MemberSummary["role"]) {
    setAssigneeIds(candidates.filter((member) => member.role === role).map((member) => member.id));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!state) return;
    setBusy(true);
    setError(null);
    const body = JSON.stringify({
      title,
      description: description || null,
      priority,
      status,
      dueDate: dueDate || null,
      assigneeIds,
      labels,
      ...(state.mode === "create" ? { groupId } : {}),
    });
    try {
      if (state.mode === "edit") {
        await api(`/tasks/${state.task.id}`, { method: "PATCH", body });
      } else {
        await api("/tasks", { method: "POST", body });
      }
      await onSaved();
    } catch {
      setError("保存できませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={!!state && state.mode !== "view"}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
    >
      <Box component="form" onSubmit={submit}>
        <Stack direction="row" sx={{ alignItems: "center", px: 2.5, pt: 2, gap: 1 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.secondary", flexGrow: 1 }}>
            {editing ? "タスクを編集" : "タスクを追加"}
          </Typography>
          <IconButton
            size="small"
            aria-label="閉じる"
            onClick={onClose}
            sx={{ color: "text.secondary" }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>

        <DialogContent sx={{ px: 2.5, pt: 1 }}>
          <Stack spacing={1.5}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="タスク名"
              required
              autoFocus
              fullWidth
              multiline
              slotProps={{ htmlInput: { "aria-label": "タイトル" } }}
              sx={{ ...plainInput, "& textarea, & input": { fontSize: 20, fontWeight: 700 } }}
            />
            <TextField
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="詳細を追加…"
              multiline
              minRows={3}
              fullWidth
              slotProps={{ htmlInput: { "aria-label": "詳細" } }}
              sx={plainInput}
            />

            <Divider />

            <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap", rowGap: 0.75 }}>
              {(
                [
                  ["today", `今日 (${weekdayJst(quickDue("today"))})`],
                  ["tomorrow", `明日 (${weekdayJst(quickDue("tomorrow"))})`],
                  ["weekend", `今週末 (${weekdayJst(quickDue("weekend"))})`],
                  ["nextweek", `来週 (${weekdayJst(quickDue("nextweek"))})`],
                  ["none", "なし"],
                ] as const
              ).map(([kind, text]) => (
                <Chip
                  key={kind}
                  size="small"
                  variant="outlined"
                  label={text}
                  onClick={() => setQuickDue(kind)}
                  sx={{ borderColor: "divider" }}
                />
              ))}
            </Stack>

            <Stack
              direction="row"
              sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}
            >
              <TextField
                type="date"
                value={dueDatePart(dueDate)}
                onChange={(event) => setDueDate(joinDue(event.target.value, dueTimePart(dueDate)))}
                sx={{ ...boxedInput, minWidth: 160 }}
                slotProps={{
                  htmlInput: { "aria-label": "期限日" },
                  input: {
                    startAdornment: (
                      <CalendarTodayIcon sx={{ fontSize: 18, mr: 1, color: "text.secondary" }} />
                    ),
                  },
                }}
              />
              <TextField
                type="time"
                value={dueTimePart(dueDate)}
                onChange={(event) => setDueDate(joinDue(dueDatePart(dueDate), event.target.value))}
                disabled={!dueDatePart(dueDate)}
                sx={{ ...boxedInput, minWidth: 120 }}
                slotProps={{ htmlInput: { "aria-label": "期限の時刻" } }}
              />
              <TextField
                select
                value={priority}
                onChange={(event) => setPriority(event.target.value as Priority)}
                sx={{ ...boxedInput, minWidth: 130 }}
                slotProps={{
                  select: {
                    renderValue: (value) => PRIORITY_LABELS[value as Priority],
                    inputProps: { "aria-label": "優先度" },
                  },
                  input: {
                    startAdornment: (
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          bgcolor: priorityColor[priority],
                          mr: 1,
                        }}
                      />
                    ),
                  },
                }}
              >
                {PRIORITIES.map((value) => (
                  <MenuItem key={value} value={value}>
                    {PRIORITY_LABELS[value]}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                value={status}
                onChange={(event) => setStatus(event.target.value as TaskStatus)}
                sx={{ ...boxedInput, minWidth: 150 }}
                slotProps={{
                  select: {
                    renderValue: (value) => TASK_STATUS_LABELS[value as TaskStatus],
                    inputProps: { "aria-label": "状態" },
                  },
                  input: {
                    startAdornment: (
                      <CheckCircleOutlinedIcon
                        sx={{ fontSize: 18, mr: 1, color: "text.secondary" }}
                      />
                    ),
                  },
                }}
              >
                {TASK_STATUSES.map((value) => (
                  <MenuItem key={value} value={value}>
                    {TASK_STATUS_LABELS[value]}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>

            <Box>
              <Stack
                direction="row"
                sx={{ alignItems: "center", flexWrap: "wrap", columnGap: 1, rowGap: 0.5, mb: 0.75 }}
              >
                <Typography
                  id="task-assignee-label"
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 600 }}
                >
                  担当
                </Typography>
                <Button
                  size="small"
                  sx={{ minWidth: 0, px: 0.75 }}
                  disabled={loadingCandidates}
                  onClick={() => setAssigneeIds(candidates.map((member) => member.id))}
                >
                  全員
                </Button>
                {(["owner", "facilitator", "member"] as const).map((role) => (
                  <Button
                    key={role}
                    size="small"
                    sx={{ minWidth: 0, px: 0.75 }}
                    disabled={loadingCandidates}
                    onClick={() => selectRole(role)}
                  >
                    {ROLE_LABELS[role]}
                  </Button>
                ))}
                <Button
                  size="small"
                  sx={{ minWidth: 0, px: 0.75 }}
                  onClick={() => setAssigneeIds([])}
                >
                  クリア
                </Button>
              </Stack>
              <Box
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                  maxHeight: 200,
                  overflow: "auto",
                  px: 1,
                  py: 0.5,
                }}
              >
                {candidates.length === 0 ? (
                  <Typography variant="caption" color="text.secondary">
                    {loadingCandidates ? "読み込み中..." : "候補がありません"}
                  </Typography>
                ) : (
                  <FormGroup aria-labelledby="task-assignee-label">
                    {candidates.map((member) => (
                      <FormControlLabel
                        key={member.id}
                        sx={{ display: "flex", ml: 0 }}
                        control={
                          <Checkbox
                            size="small"
                            checked={assigneeIds.includes(member.id)}
                            onChange={(event) =>
                              setAssigneeIds((prev) =>
                                event.target.checked
                                  ? [...prev, member.id]
                                  : prev.filter((id) => id !== member.id),
                              )
                            }
                          />
                        }
                        label={`${member.name} (${ROLE_LABELS[member.role]})`}
                      />
                    ))}
                  </FormGroup>
                )}
              </Box>
              {fallbackCandidates && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block", mt: 0.5 }}
                >
                  他のグループのメンバーを含む可能性があります
                </Typography>
              )}
            </Box>

            <Box>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", mb: 1 }}>
                <LabelOutlinedIcon sx={{ fontSize: 16, color: "text.secondary" }} />
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                  ラベル
                </Typography>
              </Stack>
              <LabelEditor
                value={labels}
                onChange={setLabels}
                suggestText={() => `${title} ${description}`}
              />
            </Box>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 2.5, pb: 2.5 }}>
          <Button onClick={onClose} sx={{ color: "text.secondary" }}>
            キャンセル
          </Button>
          <Button
            type="submit"
            variant="contained"
            startIcon={<SaveOutlinedIcon />}
            disabled={busy || !title.trim()}
          >
            {editing ? "保存" : "追加"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
