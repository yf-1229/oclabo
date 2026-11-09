-- グループ内のロール表記はアカウントのロールに統一する。
-- owner / facilitator アカウントはグループでも facilitator、それ以外は member とする。
UPDATE group_members
SET role = COALESCE(
  (SELECT CASE WHEN user.role IN ('owner', 'facilitator') THEN 'facilitator' ELSE 'member' END
   FROM user WHERE user.id = group_members.user_id),
  'member'
);
