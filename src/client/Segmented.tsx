import { Box, Button } from "@mui/material";

/** 罫線で区切ったセグメント。外枠が太線、区切りは外枠で止まる。 */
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
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      {items.map((item, index) => {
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
              px: 1.5,
              py: 0.25,
              fontSize: 13,
              fontWeight: selected ? 600 : 500,
              color: selected ? "background.default" : "text.secondary",
              bgcolor: selected ? "text.primary" : "transparent",
              border: 0,
              borderLeft: index === 0 ? 0 : "1px solid",
              borderColor: "divider",
              "&:hover": { bgcolor: selected ? "text.primary" : "action.hover" },
            }}
          >
            {item.label}
          </Button>
        );
      })}
    </Box>
  );
}
