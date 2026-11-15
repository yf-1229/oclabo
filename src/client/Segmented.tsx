import { Box, Button } from "@mui/material";

/** 角ばったセグメント。外枠はヘアライン、選択側はインク塗り。 */
export function Segmented<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: string }[];
}) {
  return (
    <Box
      role="tablist"
      sx={{
        display: "inline-flex",
        gap: 0.5,
        p: 0.5,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        bgcolor: "background.paper",
      }}
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <Button
            key={item.value}
            role="tab"
            aria-selected={selected}
            size="small"
            onClick={() => onChange(item.value)}
            sx={{
              minWidth: 0,
              px: 2,
              py: 0.25,
              fontSize: 13,
              borderRadius: 0.75,
              fontWeight: selected ? 600 : 400,
              color: selected ? "primary.contrastText" : "text.secondary",
              bgcolor: selected ? "primary.main" : "transparent",
              border: 0,
              "&:hover": {
                bgcolor: selected ? "primary.main" : "action.hover",
                border: 0,
              },
            }}
          >
            {item.label}
          </Button>
        );
      })}
    </Box>
  );
}
