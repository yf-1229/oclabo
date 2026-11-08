import AddIcon from "@mui/icons-material/Add";
import CheckBoxOutlinedIcon from "@mui/icons-material/CheckBoxOutlined";
import CodeIcon from "@mui/icons-material/Code";
import FormatQuoteIcon from "@mui/icons-material/FormatQuote";
import FormatListBulletedIcon from "@mui/icons-material/FormatListBulleted";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import RedoIcon from "@mui/icons-material/Redo";
import TitleIcon from "@mui/icons-material/Title";
import UndoIcon from "@mui/icons-material/Undo";
import {
  Box,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newBlockId, parseBlocks, serializeBlocks, type Block, type BlockType } from "./markdownBlocks";

const BLOCK_TYPES: Array<{ type: BlockType; label: string; icon: typeof TitleIcon }> = [
  { type: "paragraph", label: "テキスト", icon: TitleIcon },
  { type: "h1", label: "見出し1", icon: TitleIcon },
  { type: "h2", label: "見出し2", icon: TitleIcon },
  { type: "h3", label: "見出し3", icon: TitleIcon },
  { type: "bullet", label: "箇条書き", icon: FormatListBulletedIcon },
  { type: "number", label: "番号付き", icon: FormatListNumberedIcon },
  { type: "todo", label: "ToDo", icon: CheckBoxOutlinedIcon },
  { type: "quote", label: "引用", icon: FormatQuoteIcon },
  { type: "code", label: "コード", icon: CodeIcon },
];

const ICONS = Object.fromEntries(BLOCK_TYPES.map((item) => [item.type, item.icon])) as Record<
  BlockType,
  typeof TitleIcon
>;

const fontWeight: Record<BlockType, number> = {
  paragraph: 400,
  h1: 700,
  h2: 700,
  h3: 600,
  bullet: 400,
  number: 400,
  todo: 400,
  quote: 400,
  code: 400,
};

const fontSize: Record<BlockType, number> = {
  paragraph: 15,
  h1: 28,
  h2: 22,
  h3: 18,
  bullet: 15,
  number: 15,
  todo: 15,
  quote: 15,
  code: 13.5,
};

/**
 * Notion 風のブロックエディタ。入力を markdown にシリアライズして onChange に渡す。
 * Undo/Redo は markdown 全体のスナップショットで保持する。
 */
export function MarkdownEditor({
  value,
  onChange,
  placeholder = "書く…",
  minHeight = 320,
  maxLength,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  minHeight?: number;
  maxLength?: number;
}) {
  const [blocks, setBlocks] = useState<Block[]>(() => parseBlocks(value));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [typeMenu, setTypeMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [addMenu, setAddMenu] = useState<{ index: number; anchor: HTMLElement } | null>(null);

  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const lastEmitted = useRef(value);
  const [, force] = useState(0);

  // 外部から value が差し替わったときだけブロックを再構築する。
  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    past.current = [];
    future.current = [];
    setBlocks(parseBlocks(value));
    force((n) => n + 1);
  }, [value]);

  const emit = useCallback(
    (nextBlocks: Block[], record = true) => {
      const next = serializeBlocks(nextBlocks);
      // 上限超過は入力させない (サーバー側の zod と同じ値)。
      if (maxLength !== undefined && next.length > maxLength) return;
      if (record) {
        past.current = [...past.current.slice(-99), lastEmitted.current];
        future.current = [];
      }
      lastEmitted.current = next;
      setBlocks(nextBlocks);
      onChange(next);
    },
    [onChange, maxLength],
  );

  function updateText(id: string, text: string) {
    emit(blocks.map((block) => (block.id === id ? { ...block, text } : block)));
  }

  function changeType(id: string, type: BlockType) {
    emit(blocks.map((block) => (block.id === id ? { ...block, type } : block)));
    setFocusId(id);
  }

  function addBlock(index: number, type: BlockType = "paragraph") {
    const block = { id: newBlockId(), type, text: "" };
    const next = [...blocks];
    next.splice(index, 0, block);
    emit(next);
    setFocusId(block.id);
  }

  function removeBlock(id: string) {
    if (blocks.length <= 1) {
      emit([{ id: newBlockId(), type: "paragraph", text: "" }]);
      return;
    }
    const index = blocks.findIndex((block) => block.id === id);
    const next = blocks.filter((block) => block.id !== id);
    emit(next);
    setFocusId(next[Math.max(0, index - 1)]?.id ?? null);
  }

  function undo() {
    const previous = past.current.pop();
    if (previous === undefined) return;
    future.current = [...future.current, lastEmitted.current];
    lastEmitted.current = previous;
    setBlocks(parseBlocks(previous));
    onChange(previous);
    force((n) => n + 1);
  }

  function redo() {
    const next = future.current.pop();
    if (next === undefined) return;
    past.current = [...past.current, lastEmitted.current];
    lastEmitted.current = next;
    setBlocks(parseBlocks(next));
    onChange(next);
    force((n) => n + 1);
  }

  function onKeyDown(event: React.KeyboardEvent, block: Block, index: number) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      addBlock(index + 1, block.type === "code" ? "paragraph" : block.type);
      return;
    }
    if (event.key === "Backspace" && block.text === "" && blocks.length > 1) {
      event.preventDefault();
      removeBlock(block.id);
    }
  }

  const markers = useMemo(
    () =>
      blocks.map((block) => {
        if (block.type === "todo") return "☐";
        if (block.type === "bullet") return "•";
        if (block.type === "number") return "1.";
        if (block.type === "quote") return "❝";
        return "";
      }),
    [blocks],
  );

  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", bgcolor: "background.paper", p: 1 }}>
      <Stack direction="row" spacing={0.5} sx={{ mb: 1, alignItems: "center" }}>
        <Tooltip title="元に戻す">
          <span>
            <IconButton
              size="small"
              aria-label="元に戻す"
              disabled={past.current.length === 0}
              onClick={undo}
            >
              <UndoIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="やり直す">
          <span>
            <IconButton
              size="small"
              aria-label="やり直す"
              disabled={future.current.length === 0}
              onClick={redo}
            >
              <RedoIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Box sx={{ flexGrow: 1 }} />
        {maxLength !== undefined && (
          <Typography
            variant="caption"
            color={value.length > maxLength ? "error" : "text.secondary"}
          >
            {value.length.toLocaleString()} / {maxLength.toLocaleString()}
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary">
          {blocks.length} ブロック
        </Typography>
      </Stack>
      <Divider sx={{ mb: 1 }} />

      <Box sx={{ minHeight, "&:focus-within": { outline: "none" } }}>
        {blocks.map((block, index) => {
          const Icon = ICONS[block.type];
          return (
            <Box
              key={block.id}
              sx={{
                display: "flex",
                alignItems: "flex-start",
                gap: 0.5,
                "&:hover .block-tools": { opacity: 1 },
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Stack direction="row" sx={{ width: 76, alignItems: "center", pt: 1, flexShrink: 0 }}>
                <IconButton
                  size="small"
                  aria-label="ブロックの種類"
                  className="block-tools"
                  sx={{ opacity: 0, transition: "opacity 100ms", color: "text.secondary" }}
                  onClick={(event) => setTypeMenu({ id: block.id, anchor: event.currentTarget })}
                >
                  <Icon sx={{ fontSize: 16 }} />
                </IconButton>
                <Typography sx={{ color: "text.secondary", fontSize: 14, width: 20, textAlign: "center" }}>
                  {markers[index]}
                </Typography>
              </Stack>

              <TextField
                value={block.text}
                onChange={(event) => updateText(block.id, event.target.value.replace(/\n/g, ""))}
                onKeyDown={(event) => onKeyDown(event, block, index)}
                placeholder={index === 0 ? placeholder : ""}
                multiline={block.type === "code"}
                minRows={1}
                fullWidth
                autoFocus={focusId === block.id}
                onFocus={() => setFocusId(block.id)}
                slotProps={{
                  htmlInput: {
                    "aria-label": `${BLOCK_TYPES.find((item) => item.type === block.type)?.label} ブロック ${index + 1}`,
                  },
                }}
                sx={{
                  "& .MuiInputLabel-root": { display: "none" },
                  "& .MuiOutlinedInput-root": {
                    bgcolor: "transparent",
                    px: 0.5,
                    alignItems: "flex-start",
                    "& .MuiOutlinedInput-notchedOutline": { border: "none !important" },
                    "&.Mui-focused .MuiOutlinedInput-notchedOutline": { border: "none !important" },
                  },
                  "& textarea, & input": {
                    fontSize: fontSize[block.type],
                    fontWeight: fontWeight[block.type],
                    lineHeight: 1.6,
                    fontFamily:
                      block.type === "code"
                        ? "ui-monospace, SFMono-Regular, Menlo, monospace"
                        : "inherit",
                    p: 0,
                    py: 1,
                  },
                }}
              />

              <IconButton
                size="small"
                aria-label="下にブロックを追加"
                className="block-tools"
                sx={{ opacity: 0, transition: "opacity 100ms", color: "text.secondary", mt: 0.75 }}
                onClick={(event) => setAddMenu({ index: index + 1, anchor: event.currentTarget })}
              >
                <AddIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Box>
          );
        })}

        <Box
          component="button"
          type="button"
          onClick={(event) => setAddMenu({ index: blocks.length, anchor: event.currentTarget })}
          sx={{
            all: "unset",
            display: "flex",
            alignItems: "center",
            gap: 1,
            color: "text.secondary",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
            px: 1,
            py: 1,
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <AddIcon sx={{ fontSize: 16 }} />
          ブロックを追加
        </Box>
      </Box>

      <Menu
        anchorEl={typeMenu?.anchor ?? null}
        open={!!typeMenu}
        onClose={() => setTypeMenu(null)}
      >
        {BLOCK_TYPES.map((item) => {
          const ItemIcon = item.icon;
          return (
            <MenuItem
              key={item.type}
              onClick={() => {
                if (typeMenu) changeType(typeMenu.id, item.type);
                setTypeMenu(null);
              }}
            >
              <ItemIcon sx={{ fontSize: 18, mr: 1.5, color: "text.secondary" }} />
              {item.label}
            </MenuItem>
          );
        })}
        <MenuItem
          onClick={() => {
            if (typeMenu) removeBlock(typeMenu.id);
            setTypeMenu(null);
          }}
        >
          ブロックを削除
        </MenuItem>
      </Menu>

      <Menu anchorEl={addMenu?.anchor ?? null} open={!!addMenu} onClose={() => setAddMenu(null)}>
        {BLOCK_TYPES.map((item) => {
          const ItemIcon = item.icon;
          return (
            <MenuItem
              key={item.type}
              onClick={() => {
                if (addMenu) addBlock(addMenu.index, item.type);
                setAddMenu(null);
              }}
            >
              <ItemIcon sx={{ fontSize: 18, mr: 1.5, color: "text.secondary" }} />
              {item.label}
            </MenuItem>
          );
        })}
      </Menu>
    </Box>
  );
}
