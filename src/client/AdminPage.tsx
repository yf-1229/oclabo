import { Alert, Box, Button, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import type { FunnelWeek } from "../shared/funnel";
import { api } from "./api";
import { ListSkeleton } from "./Loading";

const pct = (value: number | null) => (value === null ? "—" : `${(value * 100).toFixed(1)}%`);

/** サインアップファネル (訪問 → 登録要求 → 承認 → 初回利用) の週次集計。owner 専用。 */
export function AdminPage() {
  const [weeks, setWeeks] = useState<FunnelWeek[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await api<{ weeks: FunnelWeek[] }>("/admin/funnel?weeks=12");
      setWeeks(data.weeks);
      setError(null);
    } catch {
      setError("ファネルを取得できませんでした (オーナー権限が必要です)");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, mb: 1 }}>
        <Typography variant="h5">サインアップファネル</Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button onClick={() => void load()} sx={{ color: "text.secondary" }}>
          更新
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        週次 (JST 月曜始まり)。各段階の人数と、前段階からの転換率。外部サービスへの送信はありません。
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <ListSkeleton count={4} height={44} />
      ) : (
        <Paper variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>週</TableCell>
                <TableCell align="right">訪問</TableCell>
                <TableCell align="right">登録要求</TableCell>
                <TableCell align="right">承認</TableCell>
                <TableCell align="right">初回利用</TableCell>
                <TableCell align="right">訪問→登録</TableCell>
                <TableCell align="right">登録→承認</TableCell>
                <TableCell align="right">承認→初回</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {weeks.map((week) => (
                <TableRow key={week.week}>
                  <TableCell>{week.week}</TableCell>
                  <TableCell align="right">{week.counts.site_visit}</TableCell>
                  <TableCell align="right">{week.counts.signup_requested}</TableCell>
                  <TableCell align="right">{week.counts.user_approved}</TableCell>
                  <TableCell align="right">{week.counts.first_use}</TableCell>
                  <TableCell align="right">{pct(week.conversion.signup)}</TableCell>
                  <TableCell align="right">{pct(week.conversion.approved)}</TableCell>
                  <TableCell align="right">{pct(week.conversion.firstUse)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}
    </Box>
  );
}
