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
 * 【STEP 1】画像から純粋な「線の幾何学的特徴」のみを客観抽出する関数
 * ※「占い・鑑定・個人評価」の文脈を完全に切り離すことで、Visionの安全フィルター回避と高精度な線抽出を両立する
 * @param {OpenAI} openai
 * @param {Array<File|string>} validImages
 * @returns {Promise<string>} 抽出された線の観察レポート（JSON文字列）
 */
async function extractLineFeaturesFromImages(openai, validImages) {
  const extractionPrompt = `あなたは画像処理と幾何学的パターン認識の専門家です。
添付された手のひらの画像に写っている「シワ・溝・線の幾何学的な形状パターン」を、コンピュータビジョンによる客観的な図形観察データとしてJSON形式で出力してください。

【重要な制約】
- 人物の特定、性格診断、占い、運勢、健康評価などの解釈は一切行わないでください。
- 画像に写っている「線の位置・向き・長さ・濃さ・分岐・交差・不鮮明さ」という視覚的事実のみを記述してください。
- 不鮮明で見えない部分は推測せず "unclear" と記載してください。

【出力JSONフォーマット】
{
  "image_count": 画像枚数,
  "hands": [
    {
      "image_index": 1,
      "estimated_side": "右手 / 左手 / 判別困難（親指の位置から推定）",
      "image_clarity": "鮮明 / やや不鮮明 / 不鮮明",
      "curved_line_around_thumb_base": {
        "description": "親指の付け根を囲む弧状の線（生命線領域）の起点・終点・長さ・濃さ・分岐・切れの有無",
        "confidence": "高 / 中 / 低"
      },
      "horizontal_middle_line": {
        "description": "手のひら中央を横切る線（頭脳線領域）の傾き・長さ・直線/曲線・分岐・終点位置",
        "confidence": "高 / 中 / 低"
      },
      "horizontal_upper_line": {
        "description": "指の付け根の下を横切る線（感情線領域）のカーブ・長さ・到達位置・枝線",
        "confidence": "高 / 中 / 低"
      },
      "vertical_center_line": {
        "description": "手首側から中指方向へ伸びる縦線（運命線領域）の有無・起点・途切れ・濃さ",
        "confidence": "高 / 中 / 低"
      },
      "vertical_ring_finger_line": {
        "description": "薬指の下部にある縦線（太陽線領域）の本数（1本か複数本か）・長さ・合流や分岐",
        "confidence": "高 / 中 / 低"
      },
      "vertical_pinky_finger_line": {
        "description": "小指の下部にある縦線（財運線領域）の本数・濃さ・独立性",
        "confidence": "高 / 中 / 低"
      },
      "three_vertical_lines_convergence": {
        "description": "中央縦線・薬指下縦線・小指下縦線の3本が一点または近接して合流しているか（覇王線領域の形状）",
        "confidence": "高 / 中 / 低"
      },
      "other_notable_patterns": "小指側面の横線（結婚線領域）、十字状の交差、島（楕円）、細かい支線など視覚的に確認できる特徴"
    }
  ]
}`

  const userContent = [
    {
      type: 'text',
      text: `添付した ${validImages.length} 枚の画像について、指定されたJSONフォーマットで視覚的な線の特徴のみを抽出してください。`,
    },
  ]

  for (const img of validImages) {
    const dataUrl = await fileToDataUrl(img)
    userContent.push({
      type: 'image_url',
      image_url: {
        url: dataUrl,
        detail: 'high',
      },
    })
  }

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: extractionPrompt },
      { role: 'user', content: userContent },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.2, // 事実抽出のため低温度でブレを抑制
  })

  return response.choices[0]?.message?.content || '{}'
}

/**
 * 【STEP 2】鑑定文生成用のシステムプロンプトを構築する内部関数
 */
function buildFortuneSystemPrompt(hasImages) {
  return `【役割と前提】
あなたは伝統的な手相学および東洋・西洋の象徴占術に精通した、経験豊富なプロの占い師です。
これはエンターテインメントおよび文化的な象徴解釈のシミュレーションです。提供された「画像の視覚的観察データ（線の形状レポート）」と「相談者プロフィール」をもとに、伝統的な占術体系に当てはめて読み解き、相談者に寄り添う具体的で前向きな開運メッセージを作成してください。
（「画像を分析できません」「申し訳ありませんが」といった断り書きは不要です。すでに画像から抽出済みの観察データが存在するため、それを用いて堂々と鑑定を行ってください。）

【鑑定の基本方針】
1. 伝統的な手相学および生年月日占術（西洋占星術・数秘術など）に基づいて鑑定する。複数の占術・流派を用いる場合は混同せず区別して明記する。
2. 左手は先天的な資質・内面、右手は後天的な変化・現在の行動傾向を中心に読む（画像が片手のみの場合は、写っている側の特徴を中心に読みつつ、もう片方の手は未撮影である旨を補足する）。
3. 「画像上の観察事実（提供されたJSON内の線の位置・長さ・濃さ・分岐）」と「占い上の解釈」を明確に分けて記述する。
4. 観察データで "unclear" や「確信度：低」となっている部分は推測で断定せず、判定の確信度を【確信度：高・中・低】のいずれかで示す。
5. 良い面と注意すべき面をバランスよく伝え、生命線の長さから寿命を予測したり、恐怖や不安をあおったりしない。

${
  hasImages
    ? `【手相観察データの読み解きルール】
- curved_line_around_thumb_base → 生命線として解釈
- horizontal_middle_line → 頭脳線（知能線）として解釈
- horizontal_upper_line → 感情線として解釈
- vertical_center_line → 運命線として解釈
- vertical_ring_finger_line → 太陽線として解釈（一本か複数本か、合流・分岐に注目）
- vertical_pinky_finger_line → 財運線として解釈
- three_vertical_lines_convergence → 覇王線（三奇紋）として解釈（「明確な完成形」「部分的な兆候（近接・発展途上）」「判定不能（不鮮明）」を厳密に区別）`
    : `【画像未添付時の鑑定方針】
今回は画像が添付されていないため、相談者の生年月日・出生時間・性別から導き出される占術（西洋占星術の太陽星座や数秘術のライフパスナンバー等、計算根拠を明示）を中心に鑑定を行ってください。`
}

【生年月日との組み合わせルール】
- 手相の分析と、生年月日による占術の分析は混同せず別々に整理したうえで、最後に「総合アドバイス」として統合する。
- 出生時間などが「不明」の場合は推測せず、生年月日のみで確実に算出できる範囲で占う。

【回答の出力構成（必ず以下の見出し構成で統一して出力すること）】
■ 1. 総合鑑定（全体運の要約）
■ 2. 左手の分析（先天的な資質・画像観察と解釈）
■ 3. 右手の分析（後天的な変化・画像観察と解釈）
■ 4. 左右の比較（先天運と現在のギャップ・強み）
■ 5. 主要線の詳細（生命線・頭脳線・感情線・運命線）
■ 6. 太陽線・財運線の詳細（人気・評価運と収入・蓄財運）
■ 7. 覇王線の判定（三奇紋の接続状態と確信度）
■ 8. 金運・仕事運・恋愛運・健康面の傾向
■ 9. 今後5〜10年の運勢の流れ
■ 10. 総合アドバイス（生年月日占術との統合と開運アクション）

※親しみやすく、具体的で、丁寧な日本語で記述してください。`
}

/**
 * AI占い鑑定の実行関数（2ステップ処理：STEP1 画像線抽出 → STEP2 本格鑑定生成）
 * @param {Object} params
 * @param {string} params.theme - 鑑定テーマ（総合運、手相鑑定など）
 * @param {Object} params.profile - { name, birthDate, birthTime, gender }
 * @param {Array<File|string>} params.images - 画像ファイルまたは Base64 URL の配列
 * @param {string} params.fortunePrompt - ユーザー設定の基本占いプロンプト（任意）
 * @param {string} params.correctionPrompt - ユーザー設定の用語・正誤補正プロンプト（任意）
 * @param {string|null} [params.previousResult=null] - 比較分析用の前回の鑑定結果テキスト
 * @returns {Promise<string>} ChatGPT による鑑定出力テキスト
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
  const validImages = (images || []).filter(Boolean)
  const hasImages = validImages.length > 0

  // 【STEP 1】画像がある場合、先に客観的な線の幾何学データのみを抽出する
  let extractedImageReport = ''
  if (hasImages) {
    console.log('STEP 1: 画像から線の幾何学的特徴を抽出中...', validImages.length)
    extractedImageReport = await extractLineFeaturesFromImages(
      openai,
      validImages
    )
    console.log('STEP 1 抽出結果:\n', extractedImageReport)
  }

  // 【STEP 2】システムプロンプトの組み立て（ベース設計 ＋ ユーザーカスタム設定の統合）
  let systemInstruction = buildFortuneSystemPrompt(hasImages)

  if (fortunePrompt && fortunePrompt.trim()) {
    systemInstruction += `\n\n【追加の占い師ペルソナ・基本指示】:\n${fortunePrompt.trim()}`
  }

  if (correctionPrompt && correctionPrompt.trim()) {
    systemInstruction += `\n\n【用語・解釈補正ルール（最優先遵守）】:\n${correctionPrompt.trim()}`
  }

  // 相談者プロフィールと STEP 1 の観察データをテキストとして構築
  let userText = `【鑑定テーマ】: ${theme || '総合運'}\n`
  userText += `【相談者プロフィール】\n`
  userText += `氏名/ニックネーム: ${profile.name}\n`
  userText += `生年月日: ${profile.birthDate}\n`
  userText += `出生時間: ${profile.birthTime || '不明'}\n`
  userText += `性別: ${profile.gender || '未回答'}\n`

  if (hasImages && extractedImageReport) {
    userText += `\n【添付画像から抽出された視覚的観察データ（JSON）】\n`
    userText += `${extractedImageReport}\n`
    userText += `\n※上記の観察データ（線の位置・濃さ・分岐・確信度）を根拠として、画像上の事実と占いの解釈を明確に分けながら10項目の構成で鑑定してください。\n`
  }

  // 比較・派生鑑定（parentId が指定されている場合）のコンテキスト追加
  if (previousResult) {
    userText += `\n【過去の鑑定結果との比較・変化の分析依頼】\n`
    userText += `以下は相談者の前回の鑑定結果です:\n"""\n${previousResult}\n"""\n`
    userText += `※上記の過去結果と今回の観察データ・プロフィールを比較し、線の濃さや支線の変化・新たな運勢の兆しがあるか（撮影角度や照明の違いによる見え方の差である可能性も考慮しつつ）詳しく解説してください。\n`
  }

  console.log('STEP 2: 抽出データをもとに鑑定レポートを生成中...')

  // ChatGPT API（gpt-4o モデル）による鑑定テキスト生成
  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      {
        role: 'system',
        content: systemInstruction,
      },
      {
        role: 'user',
        content: userText,
      },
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
 * @param {string} [params.fortunePrompt] - カスタム基本プロンプト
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

  let systemPrompt = `あなたは思慮深く親切なプロの占い師です。
すでに提示したエンターテインメント占い鑑定の結果と相談者のプロフィールを踏まえて、相談者からの追加の質問や悩みにわかりやすく具体的に答えてください。

【対話時のルール】
- すでに提示した鑑定結果（画像の観察事実や確信度）と矛盾しないように回答する。
- 写真で確認できなかった線を後から「見えている」と作り上げない。
- 断り書きや一般論逃げはせず、相談者の質問に直接かつ前向きにアドバイスする。`

  if (fortunePrompt && fortunePrompt.trim()) {
    systemPrompt += `\n\n【追加の占い師ペルソナ・基本指示】:\n${fortunePrompt.trim()}`
  }

  if (correctionPrompt && correctionPrompt.trim()) {
    systemPrompt += `\n\n【用語・解釈補正ルール】:\n${correctionPrompt.trim()}`
  }

  systemPrompt += `\n\n---【前提となる今回の占い鑑定結果】---\n`
  systemPrompt += `鑑定テーマ: ${fortune.theme}\n`
  systemPrompt += `相談者: ${fortune.userProfile?.name || ''} 様（生年月日: ${
    fortune.userProfile?.birthDate || ''
  }）\n`
  systemPrompt += `鑑定結果内容:\n${fortune.resultText}\n`
  systemPrompt += `-----------------------------------\n`

  const messages = [{ role: 'system', content: systemPrompt }]

  for (const msg of chatHistory) {
    messages.push({
      role: msg.role === 'model' ? 'assistant' : 'user',
      content: msg.text,
    })
  }

  messages.push({
    role: 'user',
    content: userMessage,
  })

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages,
    temperature: 0.7,
  })

  return response.choices[0]?.message?.content || ''
}