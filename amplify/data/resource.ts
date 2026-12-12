import { type ClientSchema, a, defineData } from '@aws-amplify/backend';

const schema = a.schema({
  // ユーザーごとのカスタムプロンプト設定テーブル
  CustomPrompt: a
    .model({
      correctionPrompt: a.string(), // 用語・解釈補正プロンプト
      fortunePrompt: a.string(),    // 占い実行基本プロンプト
    })
    .authorization((allow) => [allow.owner()]),

  // 占い鑑定結果・履歴テーブル
  Fortune: a
    .model({
      theme: a.string().required(),       // 鑑定テーマ（総合運、手相鑑定など）
      userProfile: a.json().required(),   // 相談者プロフィール（氏名・生年月日等）
      imageUrls: a.string().array(),      // Base64文字列 または S3パス配列
      resultText: a.string().required(),  // ChatGPT API による鑑定結果本文
      parentId: a.string(),               // 分岐・比較鑑定元のID（初回はnull）
      chatHistory: a.json(),              // 対話型AIチャットの履歴配列
    })
    .authorization((allow) => [allow.owner()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});