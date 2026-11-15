import { Box, Button } from "@mui/material";

/** ピル型のセグメント。外枠は黒 1px、選択側は黒塗りで角丸。 */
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
        borderColor: "text.primary",
        borderRadius: 1600,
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
              borderRadius: 1600,
              fontWeight: selected ? 700 : 500,
              color: selected ? "background.paper" : "text.secondary",
              bgcolor: selected ? "text.primary" : "transparent",
              border: 0,
              "&:hover": {
                bgcolor: selected ? "text.primary" : "action.hover",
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
