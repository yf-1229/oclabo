import { useEffect, useRef, useState, type ReactNode } from "react";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import NotificationsIcon from "@mui/icons-material/Notifications";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PushPinIcon from "@mui/icons-material/PushPin";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import RestoreIcon from "@mui/icons-material/Restore";
import SearchIcon from "@mui/icons-material/Search";
import { Box, Button, Card, Chip, Container, InputBase, Stack, Typography } from "@mui/material";
import { PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "../shared/tasks";
import { LabelChips } from "./Labels";
import { PublicNav } from "./PublicNav";
import { Sunameri } from "./Sunameri";

const priorityColor: Record<string, string> = {
  high: "#B3453A",
  medium: "#B4771E",
  low: "#8E8B7E",
};

const SECTIONS = [
  { id: "overview-board", num: "01", title: "ボード", body: "タスクとファイルを 予定 / 進行中 / 完了 の 3 列で整理します。カードはドラッグ&ドロップで移動でき、変更は全員の画面に1秒以内に反映されます。" },
  { id: "overview-decisions", num: "02", title: "決定事項", body: "決めたことを時系列で残し、ピン留めして全員で共有します。" },
  { id: "overview-attendance", num: "03", title: "出欠", body: "イベントを作ると、メンバーが yes / no / maybe で回答します。集計は自動です。" },
  { id: "overview-logs", num: "04", title: "議事録", body: "Notion で作った議事録のリンクを登録して、概要と一緒に共有します。ワンクリックで Notion に飛べます。" },
  { id: "overview-files", num: "05", title: "ファイル", body: "共有ファイルをアップロードし、ラベルを付けて整理します。ラベル付けは AI の候補から人間が確定できます。" },
  { id: "overview-gwm", num: "06", title: "go-with-me 検索", body: "グループのファイル本文を横断で検索し、関連する抜粋を markdown でコピーできます。" },
  { id: "overview-history", num: "07", title: "履歴とロールバック", body: "すべての操作は履歴に残ります。オーナーは誤った操作を、1操作ずつ戻せます。" },
  { id: "overview-notifications", num: "08", title: "通知", body: "タスクの期限や担当の変更は、アプリ内通知で受け取れます。" },
] as const;

export function HomePage({ authenticated }: { authenticated: boolean }) {
  return (
    <Box sx={{ minHeight: "100dvh" }}>
      <PublicNav current="overview" />
      <Marquee />
      <PageBody authenticated={authenticated} />
    </Box>
  );
}

/** DESIGN.md の marquee banner: 黒帯を流れる告知。 */
function Marquee() {
  const message =
    "oclabo — すべての小さいグループへ — サークル・ゼミ・部活・勉強会・町内会・家族 — 決定事項・タスク・出欠・ファイル・議事録をひとつに — ";
  return (
    <Box
      aria-hidden
      sx={{
        mt: 2,
        bgcolor: "text.primary",
        color: "background.paper",
        overflow: "hidden",
        py: 0.75,
      }}
    >
      <Box
        sx={{
          display: "inline-flex",
          whiteSpace: "nowrap",
          minWidth: "200%",
          animation: "ocMarquee 24s linear infinite",
          "& span": {
            fontSize: 12.5,
            fontWeight: 700,
            letterSpacing: "0.06em",
            pr: 0,
          },
        }}
      >
        <span>{message.repeat(4)}</span>
        <span>{message.repeat(4)}</span>
      </Box>
    </Box>
  );
}

function PageBody({ authenticated }: { authenticated: boolean }) {
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 6, md: 10 } }}>
      <Hero authenticated={authenticated} />
      <Philosophy />
      {SECTIONS.map((section) => (
        <Reveal key={section.id}>
          <Box component="section" id={section.id} sx={{ my: { xs: 6, md: 8 }, scrollMarginTop: 72 }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "baseline", mb: 1 }}>
              <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.secondary", letterSpacing: "0.08em" }}>
                {section.num}
              </Typography>
              <Typography variant="h5">{section.title}</Typography>
            </Stack>
            <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
              {section.body}
            </Typography>
            {section.id === "overview-board" && <BoardDemo />}
            {section.id === "overview-decisions" && <DecisionsDemo />}
            {section.id === "overview-attendance" && <AttendanceDemo />}
            {section.id === "overview-logs" && <LogsDemo />}
            {section.id === "overview-files" && <FilesDemo />}
            {section.id === "overview-gwm" && <GwmDemo />}
            {section.id === "overview-history" && <HistoryDemo />}
            {section.id === "overview-notifications" && <NotificationsDemo />}
          </Box>
        </Reveal>
      ))}
      <Footer authenticated={authenticated} />
    </Container>
  );
}

/** スクロールでふわっと出現する仕掛け */
function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Box
      ref={ref}
      sx={{
        opacity: shown ? 1 : 0,
        transform: shown ? "none" : "translateY(16px)",
        transition: "opacity 600ms ease, transform 600ms ease",
      }}
    >
      {children}
    </Box>
  );
}

function Hero({ authenticated }: { authenticated: boolean }) {
  return (
    <Stack sx={{ maxWidth: 720, mb: { xs: 4, md: 6 } }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1 }}>
        <Sunameri />
        <Typography variant="caption" color="text.secondary">
          すべての小さいグループへ
        </Typography>
      </Stack>
      <Typography variant="h3" sx={{ mb: 1.5, lineHeight: 1.25 }}>
        小さいグループの、
        <br />
        ぜんぶ入り。
      </Typography>
      <Typography variant="body1" color="text.secondary">
        サークル、ゼミ、部活、勉強会、町内会、家族、小さな会社。3〜10 人くらいの集まりの
        決定事項・タスク・出欠・共有ファイル・議事録を 1 か所にまとめます。
        変更は履歴に残り、リアルタイムで全員に同期されます。
      </Typography>
      <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
        <Button variant="contained" size="large" endIcon={<ArrowForwardIcon />} href={authenticated ? "/home" : "/login"}>
          {authenticated ? "アプリを開く" : "ログイン / 新規登録"}
        </Button>
        <Button size="large" sx={{ color: "text.secondary" }} href="/preview">
          プレビューを見る
        </Button>
      </Stack>
    </Stack>
  );
}

function Footer({ authenticated }: { authenticated: boolean }) {
  return (
    <Stack sx={{ mt: 10, pt: 4, borderTop: "1px solid", borderColor: "divider" }} spacing={1.5}>
      <Typography variant="body1">
        3 人から、はじめられます。{authenticated ? "" : "招待リンクを送るだけなので、メンバーに説明は要りません。"}
      </Typography>
      <Button variant="contained" size="large" endIcon={<ArrowForwardIcon />} href={authenticated ? "/home" : "/login"}>
        {authenticated ? "アプリを開く" : "ログイン / 新規登録"}
      </Button>
      <Stack direction="row" spacing={1}>
        <Button size="small" href="/terms" sx={{ color: "text.secondary" }}>
          利用規約
        </Button>
        <Typography sx={{ color: "text.secondary", alignSelf: "center" }}>/</Typography>
        <Button size="small" href="/privacy" sx={{ color: "text.secondary" }}>
          プライバシーポリシー
        </Button>
        <Typography sx={{ color: "text.secondary", alignSelf: "center" }}>/</Typography>
        <Button size="small" href="/licenses" sx={{ color: "text.secondary" }}>
          オープンソースライセンス
        </Button>
      </Stack>
    </Stack>
  );
}

/** 思想セクション。誰のための道具かを、機能より先に置く。 */
const SMALL_GROUPS = [
  { name: "サークル", note: "年間の予定と、決めたこと" },
  { name: "ゼミ・研究室", note: "輪読の当番と、議事録" },
  { name: "部活", note: "出欠と、大会までのタスク" },
  { name: "勉強会", note: "次回の日程と、配布資料" },
  { name: "町内会・PTA", note: "回覧の内容と、役割分担" },
  { name: "家族", note: "これからの予定と、共有したいこと" },
  { name: "小さな会社", note: "案件の進み具合と、決定事項" },
  { name: "実行委員会", note: "担当と、締め切り" },
] as const;

const PRINCIPLES = [
  {
    num: "01",
    title: "小さく始められる",
    body: "1 人がグループを作れば、その場で使えます。設定を埋める必要はありません。人数が増えるほど効いてくる権限や履歴は、少人数でも邪魔にならない場所にあります。",
  },
  {
    num: "02",
    title: "招待はリンク 1 つ",
    body: "10 桁のコードを読み上げるのではなく、招待リンクを LINE やメールに貼るだけ。非技術者の集まりでも、参加の説明でつまずきません。",
  },
  {
    num: "03",
    title: "承認はグループ次第",
    body: "見知らぬ人が来る場は承認制、身内だけの場は承認なし。どちらもグループごとに選べます。既定は安全側で、あとから切り替えられます。",
  },
] as const;

function Philosophy() {
  return (
    <Reveal>
      <Box component="section" id="overview-why" sx={{ my: { xs: 5, md: 7 }, scrollMarginTop: 72 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.secondary", letterSpacing: "0.08em", mb: 1 }}>
          00 / 思想
        </Typography>
        <Typography variant="h4" sx={{ mb: 1.5 }}>
          すべての小さいグループへ
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 720, lineHeight: 1.9 }}>
          大きな組織のための道具は、もう十分にあります。足りないのは、3 人で始めたサークルや、
          月に一度集まる町内会のような「小さいグループ」のための場所です。
          oclabo は、そのどれにも同じ形で用意されます。
        </Typography>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(4, minmax(0, 1fr))" },
            gap: "1px",
            bgcolor: "divider",
            border: "1px solid",
            borderColor: "divider",
            mt: 3,
          }}
        >
          {SMALL_GROUPS.map((group) => (
            <Box key={group.name} sx={{ bgcolor: "background.paper", p: 2 }}>
              <Typography sx={{ fontSize: 15, fontWeight: 600, mb: 0.5 }}>{group.name}</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                {group.note}
              </Typography>
            </Box>
          ))}
        </Box>

        <Stack direction={{ xs: "column", md: "row" }} spacing={{ xs: 2, md: 3 }} sx={{ mt: 3 }}>
          {PRINCIPLES.map((principle) => (
            <Box key={principle.num} sx={{ flex: 1, borderTop: "2px solid", borderColor: "text.primary", pt: 1.5 }}>
              <Typography sx={{ fontSize: 12, fontWeight: 700, color: "text.secondary", letterSpacing: "0.08em", mb: 0.5 }}>
                {principle.num}
              </Typography>
              <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 0.75 }}>{principle.title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.8 }}>
                {principle.body}
              </Typography>
            </Box>
          ))}
        </Stack>
      </Box>
    </Reveal>
  );
}

// --- 各機能のデモ。UI は実際のページと同じ構成。 ---

type DemoTask = { title: string; priority: "high" | "medium" | "low"; due?: string; assignee: string; labels: string[] };

const BOARD_SAMPLE: Record<TaskStatus, DemoTask[]> = {
  todo: [
    { title: "ロゴの候補を出す", priority: "medium", assignee: "yuta", labels: ["デザイン"] },
    { title: "会場の下見", priority: "low", due: "11/25", assignee: "未割当", labels: [] },
  ],
  doing: [{ title: "メンバーへの依頼をまとめる", priority: "high", due: "11/20", assignee: "branchead", labels: ["依頼"] }],
  done: [{ title: "キックオフ議事録を共有", priority: "medium", assignee: "yuta", labels: ["議事録", "会議"] }],
};

function BoardDemo() {
  const [tasks, setTasks] = useState(BOARD_SAMPLE);

  function advance(title: string, from: TaskStatus) {
    const order = TASK_STATUSES;
    const next = order[(order.indexOf(from) + 1) % order.length] ?? "todo";
    setTasks((current) => {
      const moved = current[from].find((task) => task.title === title);
      if (!moved) return current;
      return {
        ...current,
        [from]: current[from].filter((task) => task.title !== title),
        [next]: [...current[next], moved],
      };
    });
  }

  return (
    <Box sx={{ display: "flex", gap: 0, alignItems: "flex-start", overflowX: "auto", pb: 2 }}>
      {TASK_STATUSES.map((status) => (
        <Box
          key={status}
          sx={{
            flex: { xs: "0 0 85%", sm: "0 0 300px" },
            borderRight: "1px solid",
            borderColor: "divider",
            px: 1.5,
            py: 1.5,
            "&:last-child": { borderRight: 0 },
          }}
        >
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              mx: -1.5,
              px: 1.5,
              pb: 1,
              mb: 1.5,
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{TASK_STATUS_LABELS[status]}</Typography>
            <Typography variant="caption" color="text.secondary">
              {tasks[status].length}
            </Typography>
          </Stack>
          <Stack spacing={1}>
            {tasks[status].map((task) => (
              <Card
                key={task.title}
                onClick={() => advance(task.title, status)}
                title="クリックで次の状態へ"
                sx={{ p: 1.25, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
              >
                <Typography sx={{ fontSize: 14, lineHeight: 1.45 }}>{task.title}</Typography>
                <Stack direction="row" sx={{ mt: 1, alignItems: "center", columnGap: 1.5, flexWrap: "wrap" }}>
                  <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.6 }}>
                    <Box sx={{ width: 8, height: 8, bgcolor: priorityColor[task.priority] }} />
                    <Typography variant="caption" color="text.secondary">
                      {PRIORITY_LABELS[task.priority]}
                    </Typography>
                  </Box>
                  {task.due && (
                    <Typography variant="caption" color="text.secondary">
                      {task.due}
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary">
                    {task.assignee}
                  </Typography>
                </Stack>
                {task.labels.length > 0 && (
                  <Stack direction="row" sx={{ mt: 0.75, gap: 0.5, flexWrap: "wrap" }}>
                    {task.labels.map((label) => (
                      <Chip key={label} size="small" label={label} sx={{ height: 20, fontSize: 11 }} />
                    ))}
                  </Stack>
                )}
              </Card>
            ))}
          </Stack>
          <Typography variant="caption" color="text.disabled" sx={{ display: "block", mt: 1, px: 0.5 }}>
            デモ: カードをクリックすると状態が進みます
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function DecisionsDemo() {
  const [pinned, setPinned] = useState(true);
  return (
    <Card sx={{ p: 2, maxWidth: 560 }}>
      <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
        <PushPinIcon fontSize="small" sx={{ color: pinned ? "primary.main" : "text.disabled" }} />
        <Typography sx={{ fontSize: 16, fontWeight: 600 }}>ロゴは青系で進める</Typography>
        <Typography variant="caption" color="text.secondary">
          2026-11-06
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button
          size="small"
          startIcon={pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}
          onClick={() => setPinned((p) => !p)}
        >
          {pinned ? "ピン留め中" : "ピン留め"}
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, lineHeight: 1.7 }}>
        キックオフでの合意。次回ミーティングで最終案を確認します。
      </Typography>
    </Card>
  );
}

const ATTENDANCE_COLOR: Record<string, string> = { yes: "success.main", no: "error.main", maybe: "warning.main" };

function AttendanceDemo() {
  const base = { yes: 3, no: 1, maybe: 1 };
  const [vote, setVote] = useState<"yes" | "no" | "maybe" | null>("yes");
  const counts = {
    yes: base.yes + (vote === "yes" ? 1 : 0),
    no: base.no + (vote === "no" ? 1 : 0),
    maybe: base.maybe + (vote === "maybe" ? 1 : 0),
  };
  return (
    <Card sx={{ p: 2, maxWidth: 560 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <CalendarTodayIcon fontSize="small" sx={{ color: "text.secondary" }} />
        <Typography sx={{ fontSize: 16, fontWeight: 600 }}>次回ミーティング</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        2026-11-20 19:00 @ オンライン
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: "center", flexWrap: "wrap" }}>
        <Chip size="small" icon={<CheckCircleOutlinedIcon />} label={`出席 ${counts.yes}人`} sx={{ color: ATTENDANCE_COLOR.yes }} />
        <Chip size="small" label={`欠席 ${counts.no}人`} variant="outlined" />
        <Chip size="small" label={`未定 ${counts.maybe}人`} variant="outlined" />
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <Typography variant="caption" color="text.secondary" sx={{ alignSelf: "center" }}>
          あなたの回答:
        </Typography>
        {(["yes", "no", "maybe"] as const).map((value) => (
          <Chip
            key={value}
            size="small"
            clickable
            label={{ yes: "出席", no: "欠席", maybe: "未定" }[value]}
            color={vote === value ? "primary" : "default"}
            variant={vote === value ? "filled" : "outlined"}
            onClick={() => setVote((current) => (current === value ? null : value))}
          />
        ))}
      </Stack>
    </Card>
  );
}

const MINUTE_SAMPLE = [
  { title: "キックオフ", date: "11/03", url: "https://notion.so/kickoff", body: "ロゴの方向性と次回予定を決定" },
  { title: "定例ミーティング", date: "11/10", url: "https://notion.so/weekly-1110", body: "リリース準備のタスク割り当てを確認" },
];

function LogsDemo() {
  return (
    <Card sx={{ p: 2, maxWidth: 560 }}>
      {MINUTE_SAMPLE.map((minute) => (
        <Box key={minute.url} sx={{ py: 0.75, borderBottom: "1px solid", borderColor: "divider", "&:last-child": { borderBottom: 0 } }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "baseline" }}>
            <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{minute.title}</Typography>
            <Typography variant="caption" color="text.secondary">
              {minute.date}
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ mt: 0.25 }}>
            {minute.body}
          </Typography>
          <Button
            size="small"
            variant="outlined"
            href={minute.url}
            target="_blank"
            rel="noopener noreferrer"
            startIcon={<OpenInNewIcon fontSize="small" />}
            sx={{ mt: 0.5 }}
          >
            Notion で開く
          </Button>
        </Box>
      ))}
    </Card>
  );
}

const FILE_SAMPLE = [
  { filename: "キックオフ議事録.md", kind: "Markdown", labels: ["議事録", "会議"] },
  { filename: "企画書.md", kind: "Markdown", labels: ["設計"] },
  { filename: "予算.xlsx", kind: "表", labels: [] },
];

function FilesDemo() {
  const [active, setActive] = useState<string>("すべて");
  const labels = ["すべて", ...new Set(FILE_SAMPLE.flatMap((file) => file.labels))];
  const visible = active === "すべて" ? FILE_SAMPLE : FILE_SAMPLE.filter((file) => file.labels.includes(active));
  return (
    <Box sx={{ maxWidth: 560 }}>
      <Stack direction="row" spacing={0.5} sx={{ mb: 1.5, flexWrap: "wrap" }}>
        {labels.map((label) => (
          <Chip
            key={label}
            size="small"
            label={label}
            clickable
            color={active === label ? "primary" : "default"}
            variant={active === label ? "filled" : "outlined"}
            onClick={() => setActive(label)}
          />
        ))}
      </Stack>
      {visible.map((file) => (
        <Card key={file.filename} sx={{ p: 1.25, mb: 1 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
            <InsertDriveFileOutlinedIcon fontSize="small" sx={{ color: "text.secondary", mt: "2px" }} />
            <Box>
              <Typography sx={{ fontSize: 14, lineHeight: 1.45 }}>{file.filename}</Typography>
              <Typography variant="caption" color="text.secondary">
                {file.kind}
              </Typography>
              {file.labels.length > 0 && (
                <Box sx={{ mt: 0.75 }}>
                  <LabelChips labels={file.labels} />
                </Box>
              )}
            </Box>
          </Stack>
        </Card>
      ))}
      {visible.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          このラベルのファイルはありません
        </Typography>
      )}
    </Box>
  );
}

function GwmDemo() {
  const [copied, setCopied] = useState(false);
  const sample = "- 実行基盤: Cloudflare Workers + Static Assets\n- DB: D1 (リアルタイム同期は Durable Object 経由)";
  return (
    <Box sx={{ maxWidth: 560 }}>
      <InputBase
        defaultValue="デプロイ構成について"
        startAdornment={<SearchIcon fontSize="small" sx={{ mr: 1, color: "text.secondary" }} />}
        sx={{ border: "1px solid", borderRadius: 1, borderColor: "divider", px: 1, py: 0.5, mb: 1 }}
      />
      <Card sx={{ p: 1.5, mb: 1 }}>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
          企画書.md / 手動ラベル
        </Typography>
        <Typography variant="body2" sx={{ whiteSpace: "pre-line" }}>
          {sample}
        </Typography>
      </Card>
      <Button
        size="small"
        variant="outlined"
        onClick={() => {
          void navigator.clipboard?.writeText(sample).catch(() => undefined);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }}
      >
        {copied ? "コピーしました" : "マークダウンをコピー"}
      </Button>
    </Box>
  );
}

type HistoryEntry = { id: number; entity: string; action: string };

const HISTORY_INITIAL: HistoryEntry[] = [
  { id: 1, entity: "決定事項: ロゴは青系で進める", action: "作成" },
  { id: 2, entity: "タスク: 会場の下見", action: "更新" },
];

function HistoryDemo() {
  const [logs, setLogs] = useState<HistoryEntry[]>(HISTORY_INITIAL);
  const nextId = useRef(3);
  return (
    <Box sx={{ maxWidth: 560 }}>
      <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
        <Button
          size="small"
          variant="outlined"
          onClick={() =>
            setLogs((current) => [...current, { id: nextId.current++, entity: "タスク: ロゴの候補を出す", action: "作成" }])
          }
        >
          タスクを作成する (例)
        </Button>
      </Stack>
      {logs.map((log) => (
        <Card key={log.id} sx={{ p: 1.5, mb: 1 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{log.entity}</Typography>
              <Typography variant="caption" color="text.secondary">
                {log.action} / yuta
              </Typography>
            </Box>
          </Stack>
        </Card>
      ))}
      <Button
        size="small"
        variant="outlined"
        startIcon={<RestoreIcon />}
        disabled={!logs.some((log) => log.action !== "ロールバック")}
        onClick={() => {
          const target = [...logs].reverse().find((log) => log.action !== "ロールバック");
          if (!target) return;
          setLogs((current) => [
            ...current,
            { id: nextId.current++, entity: target.entity, action: "ロールバック" },
          ]);
        }}
      >
        1つ戻す
      </Button>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
        ロールバックも新しい操作として履歴に残ります (実物と同じ挙動)
      </Typography>
    </Box>
  );
}

function NotificationsDemo() {
  const [items, setItems] = useState<string[]>([]);
  return (
    <Card sx={{ p: 2, maxWidth: 560 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1 }}>
        <NotificationsIcon fontSize="small" />
        <Typography sx={{ fontSize: 15, fontWeight: 600 }}>通知</Typography>
        {items.length > 0 && <Chip size="small" color="error" label={items.length} />}
        <Box sx={{ flexGrow: 1 }} />
        <Button size="small" variant="outlined" onClick={() => setItems((current) => [...current, "タスク「会場の下見」の期限が近づいています"])}>
          変更を起こす (例)
        </Button>
        <Button size="small" onClick={() => setItems([])}>
          すべて既読
        </Button>
      </Stack>
      {items.map((item, i) => (
        <Box key={`${item}-${i}`} sx={{ py: 0.75, borderTop: "1px solid", borderColor: "divider" }}>
          <Typography variant="body2">{item}</Typography>
        </Box>
      ))}
      {items.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          通知はありません
        </Typography>
      )}
    </Card>
  );
}
