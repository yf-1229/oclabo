import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CloseIcon from "@mui/icons-material/Close";
import { Box, Chip, IconButton, Stack, TextField } from "@mui/material";
import { useState, type KeyboardEvent } from "react";
import { api } from "./api";
import { stickerColor } from "./theme";

/** ラベルの表示。提案が残っていればクリックで確定できる。 */
export function LabelChips({
  labels,
  suggested = [],
  onAccept,
  onRemove,
}: {
  labels: string[];
  suggested?: string[];
  onAccept?: (label: string) => void;
  onRemove?: (label: string) => void;
}) {
  const remaining = suggested.filter((label) => !labels.includes(label));
  return (
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5 }}>
      {labels.map((label) => (
        <Chip
          key={label}
          size="small"
          label={label}
          onDelete={onRemove ? () => onRemove(label) : undefined}
          sx={{
            height: 22,
            fontSize: 11,
            bgcolor: stickerColor(label),
            borderColor: "text.primary",
          }}
        />
      ))}
      {remaining.map((label) => (
        <Chip
          key={`suggest-${label}`}
          size="small"
          variant="outlined"
          label={`提案: ${label}`}
          onClick={onAccept ? () => onAccept(label) : undefined}
          sx={{ height: 22, fontSize: 11 }}
        />
      ))}
    </Stack>
  );
}

/** チップ入力 + 自動ラベリング候補の確定。 */
export function LabelEditor({
  value,
  onChange,
  suggestText,
}: {
  value: string[];
  onChange: (labels: string[]) => void;
  suggestText?: () => string;
}) {
  const [draft, setDraft] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  function add(label: string) {
    const trimmed = label.trim().slice(0, 40);
    if (!trimmed || value.includes(trimmed)) return;
    onChange([...value, trimmed].slice(0, 20));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add(draft);
      setDraft("");
    } else if (event.key === "Backspace" && draft === "" && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  async function suggest() {
    const text = suggestText?.() ?? "";
    if (!text.trim()) return;
    setBusy(true);
    try {
      const data = await api<{ labels: string[] }>("/labels/suggest", {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      setSuggestions(data.labels.filter((label) => !value.includes(label)));
    } catch {
      setSuggestions([]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box>
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5, mb: value.length ? 1 : 0 }}>
        {value.map((label) => (
          <Chip
            key={label}
            size="small"
            label={label}
            onDelete={() => onChange(value.filter((item) => item !== label))}
            deleteIcon={<CloseIcon />}
            sx={{
              height: 22,
              fontSize: 11,
              bgcolor: stickerColor(label),
              borderColor: "text.primary",
            }}
          />
        ))}
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <TextField
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            add(draft);
            setDraft("");
          }}
          placeholder="ラベルを追加 (Enter)"
          size="small"
          fullWidth
          slotProps={{ htmlInput: { "aria-label": "ラベル" } }}
        />
        <IconButton
          size="small"
          aria-label="ラベルを自動提案"
          onClick={() => void suggest()}
          disabled={busy}
          sx={{ color: "text.secondary" }}
        >
          <AutoAwesomeIcon fontSize="small" />
        </IconButton>
      </Stack>
      {suggestions.length > 0 && (
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5, mt: 1 }}>
          {suggestions.map((label) => (
            <Chip
              key={label}
              size="small"
              variant="outlined"
              label={`提案: ${label}`}
              onClick={() => {
                add(label);
                setSuggestions(suggestions.filter((item) => item !== label));
              }}
              sx={{ height: 22, fontSize: 11 }}
            />
          ))}
        </Stack>
      )}
    </Box>
  );
}
