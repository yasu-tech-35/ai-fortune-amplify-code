import { defineStorage } from '@aws-amplify/backend';

export const storage = defineStorage({
  name: 'aiFortuneImages',
  access: (allow) => ({
    // ログインユーザー自身の専用フォルダ（entity_id）のみ読み書き・削除を許可
    'fortunes/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
    ],
  }),
});