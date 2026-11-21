import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { navigate } from "./router";
import { PublicNav } from "./PublicNav";

/** 利用規約 / プライバシーポリシーの本文。 */
const DOCS = {
  terms: {
    title: "利用規約",
    updated: "2026-11-21",
    sections: [
      {
        heading: "第1条 (適用)",
        body: "本規約は、oclabo (以下「本サービス」といいます) の利用に関する条件を定めるものです。利用者は、本サービスを利用することで、本規約の全ての条項に同意したものとみなされます。",
      },
      {
        heading: "第2条 (利用登録)",
        body: "本サービスの利用には、アカウント登録および組織への参加 (作成または招待コードでの参加と管理者の承認) が必要です。登録は Google アカウントまたはメールアドレス (ワンタイムコード認証) で行います。虚偽の情報を提供した場合、登録を取り消すことがあります。",
      },
      {
        heading: "第3条 (アカウントの管理)",
        body: "利用者は、自己のアカウントの使用について責任を負います。第三者へのアカウントの貸与・譲渡・共用は禁止します。不正利用を発見した場合は、直ちに管理者へ連絡してください。",
      },
      {
        heading: "第4条 (禁止事項)",
        body: "本サービスの利用にあたり、以下の行為を禁止します。\n・他の利用者または第三者の権利を侵害する行為\n・法令または公序良俗に反する行為\n・本サービスの運営を妨害する行為\n・本サービスのデータを、所属するグループの用途以外の目的で利用・外部へ公開する行為\n・その他、管理者が不適切と判断する行為",
      },
      {
        heading: "第5条 (コンテンツの扱い)",
        body: "利用者が本サービスに登録したタスク、決定事項、ファイル、議事録等のデータについて、グループ内での共有を目的として保存・表示します。データの著作権等の権利は、元の権利者に帰属します。",
      },
      {
        heading: "第6条 (サービスの提供・変更・終了)",
        body: "本サービスは予告なく内容を変更、または提供を中断・終了することがあります。これにより生じた損害について、故意または重大な過失がある場合を除き、責任を負いません。",
      },
      {
        heading: "第7条 (免責事項)",
        body: "本サービスは現状有姿で提供され、データの完全性・正確性・特定目的への適合性を保証しません。データの重要なものは、利用者自身でバックアップを取ることを推奨します。",
      },
      {
        heading: "第8条 (規約の変更)",
        body: "管理者は、必要に応じて本規約を変更できます。変更後は、本サービス内で告知します。",
      },
    ],
  },
  privacy: {
    title: "プライバシーポリシー",
    updated: "2026-11-21",
    sections: [
      {
        heading: "1. 収集する情報",
        body: "本サービスは、アカウント管理とサービス提供のために、以下の情報を収集します。\n・メールアドレス、アカウント表示名 (メールアドレスのローカル部から自動設定)\n・認証関連情報 (セッション、認証プロバイダのアカウント ID)\n・利用者が登録するデータ (タスク、決定事項、イベント・出欠、ファイル、議事録、通知設定など)\n・サービス運用のための技術的情報 (アクセスログ、エラーログ)",
      },
      {
        heading: "2. 利用目的",
        body: "収集した情報は、以下の目的に限定して利用します。\n・ユーザー認証とアカウント管理 (承認、権限管理)\n・グループ内でのデータ共有・リアルタイム同期・通知の提供\n・問い合わせ等への対応\n・サービスの品質向上と不正利用の防止",
      },
      {
        heading: "3. 保存と提供先",
        body: "データは本サービスの基盤 (Cloudflare) 上に保存されます。登録内容は組織ごとに分離され、同じ組織のメンバーだけが閲覧できます。運営 (サービス管理者) は、保守・障害対応・不正利用の調査および監査のために内容へアクセスする場合があります。利用者の同意なく、第三者に個人情報を提供することはありません。法令に基づく正当な要求を受けた場合を除きます。",
      },
      {
        heading: "4. 外部サービス",
        body: "本サービスは、以下の目的で外部サービスを利用する場合があります。\n・メール送信 (ワンタイムコード、通知メール): メールアドレス (Resend)\n・Google による認証: 認証に必要な最小限の情報\nこれらの各サービスの定めるプライバシーポリシーが適用されます。",
      },
      {
        heading: "5. Cookie と類似技術",
        body: "本サービスは、ログイン状態の保持のため、セッション Cookie を使用します。広告やトラッキングを目的とした Cookie は使用しません。",
      },
      {
        heading: "6. 保存期間と削除",
        body: "アカウント情報と関連データは、サービスの利用期間中保存します。退会またはデータ削除の希望がある場合は、管理者に連絡してください。合理的な期間内に削除します。",
      },
      {
        heading: "7. セキュリティ",
        body: "通信は HTTPS で暗号化され、アクセスは権限によって制御されます。とはいえ、インターネット上でのデータ送受信における完全な安全性を保証するものではありません。",
      },
      {
        heading: "8. 変更とお問い合わせ",
        body: "本ポリシーは必要に応じて変更し、本ページで告知します。ご質問や削除のご依頼は、管理者のメールアドレス宛にお願いします。",
      },
    ],
  },
  /** MIT ライセンス下の第三者コンテンツの著作権表示。 */
  licenses: {
    title: "オープンソースライセンス",
    updated: "2026-11-19",
    sections: [
      {
        heading: "css-animations",
        body: "本サービスの UI モーション (スクワッシュ & オーバーシュートによるポップイン、跳ねるドットのローディング表示) は、yui540 による css-animations (https://github.com/yui540/css-animations) を参考に作成しています。\nCopyright (c) 2025 yui540\n上記の著作物は MIT ライセンスで公開されています。MITライセンスの全文は http://opensource.org/licenses/MIT で確認できます。",
      },
    ],
  },
} as const;

export type LegalDoc = keyof typeof DOCS;

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const content = DOCS[doc];
  const others: LegalDoc[] = (Object.keys(DOCS) as LegalDoc[]).filter((key) => key !== doc);
  return (
    <Box sx={{ minHeight: "100dvh" }}>
      <PublicNav current="overview" />
      <Container maxWidth="md" sx={{ py: { xs: 4, md: 6 } }}>
        <Button size="small" startIcon={<ArrowBackIcon />} onClick={() => navigate("/")} sx={{ mb: 2, color: "text.secondary" }}>
          概要に戻る
        </Button>
        <Typography variant="h4" component="h1" gutterBottom>
          {content.title}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 3 }}>
          {content.updated} 制定
        </Typography>
        <Stack spacing={3}>
          {content.sections.map((section) => (
            <Box key={section.heading} component="section">
              <Typography sx={{ fontSize: 16, fontWeight: 700, mb: 0.5 }}>{section.heading}</Typography>
              <Typography variant="body1" color="text.secondary" sx={{ whiteSpace: "pre-line" }}>
                {section.body}
              </Typography>
            </Box>
          ))}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 5, pt: 3, borderTop: "1px solid", borderColor: "divider" }}>
          {others.map((key) => (
            <Button key={key} size="small" variant="outlined" onClick={() => navigate(`/${key}`)}>
              {DOCS[key].title}
            </Button>
          ))}
          <Button size="small" onClick={() => navigate("/")}>
            概要に戻る
          </Button>
        </Stack>
      </Container>
    </Box>
  );
}
