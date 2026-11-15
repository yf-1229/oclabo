import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/** アプリ内の確認ダイアログ。window.confirm はページを止めて見た目も素のままなので使わない。 */
export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  /** 危険な操作 (削除・ロールバック) のとき、確認ボタンを赤くする。 */
  danger?: boolean;
};

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;
type Pending = ConfirmOptions & { resolve: (accepted: boolean) => void };

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback<ConfirmFn>(
    (options) =>
      new Promise<boolean>((resolve) => {
        setPending((current) => {
          // 前の確認が残っている場合は破棄する (通常は起きない)
          current?.resolve(false);
          return { ...options, resolve };
        });
      }),
    [],
  );

  const settle = useCallback((accepted: boolean) => {
    setPending((current) => {
      current?.resolve(accepted);
      return null;
    });
  }, []);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Dialog
        open={!!pending}
        onClose={() => settle(false)}
        fullWidth
        maxWidth="xs"
        aria-labelledby="confirm-dialog-title"
      >
        <DialogTitle id="confirm-dialog-title" sx={{ fontWeight: 700 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            {pending?.danger && <DeleteOutlinedIcon sx={{ fontSize: 20, color: "error.main" }} />}
            {pending?.title ?? ""}
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-wrap" }}>
            {pending?.message}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => settle(false)} sx={{ color: "text.secondary" }}>
            キャンセル
          </Button>
          <Button
            variant="contained"
            autoFocus
            onClick={() => settle(true)}
            sx={{
              ...(pending?.danger && {
                bgcolor: "error.main",
                borderColor: "error.main",
                color: "#fff",
                "&:hover": { bgcolor: "error.dark", borderColor: "error.dark" },
              }),
            }}
          >
            {pending?.confirmLabel ?? "実行"}
          </Button>
        </DialogActions>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used within ConfirmProvider");
  return confirm;
}
