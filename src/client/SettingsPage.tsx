import DownloadIcon from "@mui/icons-material/Download";
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { EXPORT_LABELS, EXPORT_TYPES, type ExportType } from "../shared/domain";
import type { MyOrg } from "../shared/orgs";
import { api, ApiError } from "./api";
import { useConfirm } from "./confirm";
import { PageHeader } from "./PageHeader";
import { GroupPermissionsPanel, OrgRolesPanel } from "./PermissionsSettings";
import { usePermissions } from "./permissions";

export function SettingsPage({
  org,
  isOwner = false,
  showExport = true,
  showGlobalPermissions = false,
  groupId,
  onOrgChanged,
}: {
  org: MyOrg | null;
  isOwner?: boolean;
  showExport?: boolean;
  showGlobalPermissions?: boolean;
  groupId?: string | null;
  onOrgChanged?: () => Promise<void> | void;
}) {
  const { can, canManageGroup } = usePermissions();
  const confirmDialog = useConfirm();

  const [error, setError] = useState<string | null>(null);
  const [types, setTypes] = useState<ExportType[]>([...EXPORT_TYPES]);
  const [orgName, setOrgName] = useState(org?.org.name ?? "");
  const [orgDescription, setOrgDescription] = useState(org?.org.description ?? "");
  const [orgBusy, setOrgBusy] = useState(false);
  const [orgNotice, setOrgNotice] = useState<string | null>(null);

  useEffect(() => {
    setOrgName(org?.org.name ?? "");
    setOrgDescription(org?.org.description ?? "");
  }, [org?.org.id, org?.org.name, org?.org.description]);

  async function saveOrg() {
    if (!org) return;
    setOrgBusy(true);
    setError(null);
    setOrgNotice(null);
    try {
      await api(`/orgs/${org.org.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: orgName.trim(),
          description: orgDescription.trim() || null,
        }),
      });
      setOrgNotice("組織の情報を保存しました。");
      await onOrgChanged?.();
    } catch {
      setError("組織の情報を保存できませんでした。");
    } finally {
      setOrgBusy(false);
    }
  }

  async function deleteOrg() {
    if (!org) return;
    const accepted = await confirmDialog({
      title: "組織を削除しますか?",
      message: `「${org.org.name}」とそのグループ・お知らせ・役職を削除します。タスクなどのコンテンツは参照できなくなります。この操作は戻せません。`,
      confirmLabel: "削除する",
      danger: true,
    });
    if (!accepted) return;
    setOrgBusy(true);
    setError(null);
    setOrgNotice(null);
    try {
      await api(`/orgs/${org.org.id}`, { method: "DELETE" });
      await onOrgChanged?.();
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "request_failed";
      setError(
        code === "org_not_empty"
          ? "他のメンバーが残っているため削除できません。先にメンバーを退出させてください。"
          : "組織を削除できませんでした。",
      );
    } finally {
      setOrgBusy(false);
    }
  }

  async function exportMarkdown() {
    setError(null);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ types, groupId: groupId ?? null }),
      });
      if (!res.ok) throw new Error("export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `oclabo-${new Date().toISOString().slice(0, 10)}.md`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("エクスポートできませんでした");
    }
  }

  return (
    <Box>
      <PageHeader
        title="設定"
        description={showExport ? "外部連携とデータのエクスポート" : "外部連携"}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={2} sx={{ maxWidth: 720 }}>

        {showExport && can("export.run") && (
          <Card sx={{ p: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600 }}>Markdown エクスポート</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>
              対象を選んで時系列の markdown を出力します
            </Typography>
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5, mb: 2 }}>
              {EXPORT_TYPES.map((type) => (
                <FormControlLabel
                  key={type}
                  sx={{ ml: 0 }}
                  control={
                    <Checkbox
                      size="small"
                      checked={types.includes(type)}
                      onChange={(event) =>
                        setTypes((current) =>
                          event.target.checked
                            ? [...current, type]
                            : current.filter((value) => value !== type),
                        )
                      }
                    />
                  }
                  label={<Typography variant="body2">{EXPORT_LABELS[type]}</Typography>}
                />
              ))}
            </Stack>
            <Button
              variant="contained"
              startIcon={<DownloadIcon />}
              onClick={() => void exportMarkdown()}
              disabled={types.length === 0}
            >
              エクスポート
            </Button>
          </Card>
        )}

        {org && can("org.manage") && (
          <Card sx={{ p: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 0.5 }}>組織の情報</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              組織名と説明はメンバーの画面に表示されます。
            </Typography>
            {orgNotice && (
              <Alert severity="success" sx={{ mb: 1.5 }} onClose={() => setOrgNotice(null)}>
                {orgNotice}
              </Alert>
            )}
            <Stack spacing={1.5}>
              <TextField
                label="組織名"
                value={orgName}
                onChange={(event) => setOrgName(event.target.value)}
                size="small"
                disabled={orgBusy}
                slotProps={{ htmlInput: { maxLength: 60 } }}
              />
              <TextField
                label="説明 (任意)"
                value={orgDescription}
                onChange={(event) => setOrgDescription(event.target.value)}
                size="small"
                multiline
                minRows={2}
                disabled={orgBusy}
                slotProps={{ htmlInput: { maxLength: 300 } }}
              />
              <Box>
                <Button
                  variant="contained"
                  onClick={() => void saveOrg()}
                  disabled={
                    orgBusy ||
                    orgName.trim().length === 0 ||
                    (orgName.trim() === org.org.name &&
                      (orgDescription.trim() || "") === (org.org.description ?? ""))
                  }
                >
                  保存
                </Button>
              </Box>
            </Stack>
          </Card>
        )}

        {org && can("org.manage") && (
          <Card sx={{ p: 2, borderColor: "error.main" }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 0.5 }}>組織の削除</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              メンバーが自分だけのときに削除できます。タスクやファイルなどのコンテンツは参照できなくなります。
            </Typography>
            <Button
              variant="outlined"
              color="error"
              onClick={() => void deleteOrg()}
              disabled={orgBusy}
            >
              組織を削除
            </Button>
          </Card>
        )}

        {showGlobalPermissions && (
          <Card sx={{ p: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 0.5 }}>役職と権限</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              組織の役職を作り、できる操作を決めます。メンバーには「メンバー」タブから割り当てます。
            </Typography>
            <OrgRolesPanel org={org} />
          </Card>
        )}

        {groupId && (canManageGroup || isOwner) && (
          <Card sx={{ p: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 1.5 }}>メンバーの権限</Typography>
            <GroupPermissionsPanel groupId={groupId} />
          </Card>
        )}
      </Stack>
    </Box>
  );
}
