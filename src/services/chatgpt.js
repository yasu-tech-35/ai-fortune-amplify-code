import OpenAI from 'openai'

/**
 * Vite の環境変数から OpenAI API キーを読み込んでクライアントを取得
 */
function getOpenAIClient() {
  const apiKey = import.meta.env.VITE_OPENAI_API_KEY
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'OpenAI API キーが設定されていません。.env ファイルに VITE_OPENAI_API_KEY を設定し、npm run dev を再起動してください。'
    )
  }
  return new OpenAI({
    apiKey: apiKey.trim(),
    dangerouslyAllowBrowser: true, // フロントエンド直接呼び出し時に必要
  })
}

/**
 * File オブジェクトまたは Base64 Data URL を ChatGPT API が要求する Data URL 形式に変換
 * @param {File|string} fileOrBase64
 * @returns {Promise<string>} "data:image/jpeg;base64,..." 形式の文字列
 */
async function fileToDataUrl(fileOrBase64) {
  if (typeof fileOrBase64 === 'string' && fileOrBase64.startsWith('data:')) {
    return fileOrBase64
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = (error) => reject(error)
    reader.readAsDataURL(fileOrBase64)
  })
}

/**
 * AI占い鑑定の実行関数（ChatGPT API / gpt-4o-mini 使用）
 */
export async function runFortuneTelling({
  theme,
  profile,
  images = [],
  fortunePrompt,
  correctionPrompt,
  previousResult = null,
}) {
  const openai = getOpenAIClient()

  let systemInstruction =
    fortunePrompt ||
    'あなたは親切で高度な鑑定技術を持つプロの占い師です。相談者に寄り添い、具体的で前向きなアドバイスを行ってください。'

  if (correctionPrompt) {
    systemInstruction += `\n\n【用語・誤り正し補正ルール】:\n${correctionPrompt}`
  }

  let userText = `【鑑定テーマ】: ${theme || '総合運'}\n`
  userText += `【相談者プロフィール】\n`
  userText += `氏名/ニックネーム: ${profile.name}\n`
  userText += `生年月日: ${profile.birthDate}\n`
  userText += `出生時間: ${profile.birthTime || '不明'}\n`
  userText += `性別: ${profile.gender || '未回答'}\n`

  if (previousResult) {
    userText += `\n【過去の鑑定結果との比較・変化の分析依頼】\n`
    userText += `以下は相談者の過去の鑑定結果です:\n"${previousResult}"\n`
    userText += `上記の過去結果と今回新しく提供されたプロフィール・画像を比較し、どのような変化や新たな運勢の兆しが出ているかを詳しく解説・アドバイスしてください。\n`
  }

  const userContent = [{ type: 'text', text: userText }]

  for (const img of images) {
    if (img) {
      const dataUrl = await fileToDataUrl(img)
      userContent.push({
        type: 'image_url',
        image_url: {
          url: dataUrl,
          detail: 'high',
        },
      })
    }
  }

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: userContent },
    ],
    temperature: 0.7,
  })

  return response.choices[0]?.message?.content || ''
}

/**
 * 鑑定結果に対する対話型AIチャット関数
 * @param {Object} params
 * @param {Object} params.fortune - 今回のベースとなる鑑定レコード（theme, userProfile, resultText）
 * @param {Array} params.chatHistory - これまでのチャット履歴配列 [{ role: 'user'|'model', text: '...' }]
 * @param {string} params.userMessage - 今回ユーザーが新しく送信した質問テキスト
 * @param {string} params.fortunePrompt - カスタム基本プロンプト
 * @param {string} [params.correctionPrompt] - カスタム用語補正プロンプト
 * @returns {Promise<string>} AI（ChatGPT）の回答テキスト
 */
export async function chatWithFortune({
  fortune,
  chatHistory = [],
  userMessage,
  fortunePrompt,
  correctionPrompt,
}) {
  const openai = getOpenAIClient()

  // 1. システムプロンプトに大元の鑑定結果と相談者情報を組み込む
  let systemPrompt =
    fortunePrompt ||
    'あなたは思慮深く親切なプロの占い師です。すでに提示した占い鑑定の結果と相談者のプロフィールを踏まえて、相談者からの追加の質問や悩みにわかりやすく具体的に答えてください。'

  if (correctionPrompt) {
    systemPrompt += `\n\n【用語・誤り正し補正ルール】:\n${correctionPrompt}`
  }

  systemPrompt += `\n\n---【前提となる今回の占い鑑定結果】---\n`
  systemPrompt += `鑑定テーマ: ${fortune.theme}\n`
  systemPrompt += `相談者: ${fortune.userProfile?.name || ''} 様（生年月日: ${
    fortune.userProfile?.birthDate || ''
  }）\n`
  systemPrompt += `鑑定結果内容:\n${fortune.resultText}\n`
  systemPrompt += `-----------------------------------\n`

  // 2. ChatGPT API の messages 配列を構築
  const messages = [{ role: 'system', content: systemPrompt }]

  // 過去のチャット履歴を順番に展開（DB上の 'model' は OpenAI の 'assistant' ロールへマッピング）
  for (const msg of chatHistory) {
    messages.push({
      role: msg.role === 'model' ? 'assistant' : 'user',
      content: msg.text,
    })
  }

  // 今回の新しい質問を追加
  messages.push({
    role: 'user',
    content: userMessage,
  })

  // 3. ChatGPT API（gpt-4o-mini）へリクエスト送信
  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages,
    temperature: 0.7,
  })

  return response.choices[0]?.message?.content || ''
}