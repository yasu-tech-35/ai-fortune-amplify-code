import React, { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { client, resolveImageUrl } from '../amplify'
import { chatWithFortune } from '../services/chatgpt'

export default function DivinationDetail() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [fortune, setFortune] = useState(null)
  const [displayImages, setDisplayImages] = useState([])
  const [customPrompts, setCustomPrompts] = useState({
    fortunePrompt: '',
    correctionPrompt: '',
  })
  const [chatHistory, setChatHistory] = useState([])
  const [inputMessage, setInputMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)

  // チャット欄の自動スクロール用参照
  const chatEndRef = useRef(null)

  useEffect(() => {
    let isMounted = true

    async function fetchData() {
      setLoading(true)
      setDisplayImages([])

      try {
        // 1. DynamoDB から鑑定レコードを取得
        const { data: item, errors } = await client.models.Fortune.get({
          id,
        })

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        if (isMounted && item) {
          // userProfile の JSON パース
          const parsedProfile =
            typeof item.userProfile === 'string'
              ? JSON.parse(item.userProfile)
              : item.userProfile || {}

          // chatHistory の JSON パース
          const parsedChatHistory =
            typeof item.chatHistory === 'string'
              ? JSON.parse(item.chatHistory)
              : Array.isArray(item.chatHistory)
              ? item.chatHistory
              : []

          setFortune({
            ...item,
            userProfile: parsedProfile,
          })
          setChatHistory(parsedChatHistory)

          // 画像URLの解決（Base64 または Amazon S3 署名付きURL）
          if (item.imageUrls && item.imageUrls.length > 0) {
            const resolvedUrls = await Promise.all(
              item.imageUrls.map(async (rawPath) => {
                try {
                  return await resolveImageUrl(rawPath)
                } catch (imgErr) {
                  console.warn('画像URL解決エラー:', imgErr)
                  return ''
                }
              })
            )
            if (isMounted) {
              setDisplayImages(resolvedUrls.filter(Boolean))
            }
          }
        } else if (isMounted) {
          setFortune(null)
        }

        // 2. カスタムプロンプト設定を取得（チャット応答にも人格・補正ルールを適用）
        const { data: promptItems } = await client.models.CustomPrompt.list()
        if (isMounted && promptItems && promptItems.length > 0) {
          const sortedPrompts = [...promptItems].sort(
            (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
          )
          setCustomPrompts({
            fortunePrompt: sortedPrompts[0].fortunePrompt || '',
            correctionPrompt: sortedPrompts[0].correctionPrompt || '',
          })
        }
      } catch (err) {
        console.error('データ取得エラー:', err)
        if (isMounted) setFortune(null)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    fetchData()

    return () => {
      isMounted = false
    }
  }, [id])

  // チャット履歴が更新されたらチャット欄の最下部へ自動スクロール
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatHistory, sending])

  // チャットメッセージ送信処理
  const handleSendMessage = async (e) => {
    e.preventDefault()
    if (!inputMessage.trim() || sending || !fortune) return

    const userText = inputMessage.trim()
    setInputMessage('')
    setSending(true)

    // ユーザーのメッセージを画面に即時追加（楽観的UI更新）
    const newUserMsg = {
      role: 'user',
      text: userText,
      timestamp: new Date().toISOString(),
    }
    const updatedHistoryWithUser = [...chatHistory, newUserMsg]
    setChatHistory(updatedHistoryWithUser)

    try {
      // 1. ChatGPT API へ過去の履歴ごと送信して回答を生成
      const aiResponseText = await chatWithFortune({
        fortune,
        chatHistory, // 直前までの履歴を渡す
        userMessage: userText,
        fortunePrompt: customPrompts.fortunePrompt,
        correctionPrompt: customPrompts.correctionPrompt,
      })

      // 2. AI の回答メッセージを履歴に追加
      const newAiMsg = {
        role: 'model',
        text: aiResponseText,
        timestamp: new Date().toISOString(),
      }
      const finalHistory = [...updatedHistoryWithUser, newAiMsg]
      setChatHistory(finalHistory)

      // 3. AWS Amplify Data（DynamoDB）の chatHistory を更新して永続化
      const { errors } = await client.models.Fortune.update({
        id,
        chatHistory: JSON.stringify(finalHistory),
      })

      if (errors && errors.length > 0) {
        throw new Error(errors[0].message)
      }
    } catch (err) {
      console.error('チャットエラー:', err)
      alert('AIからの応答取得または保存に失敗しました: ' + err.message)
      // エラー時は送信前の履歴に戻す
      setChatHistory(chatHistory)
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return (
      <div className="d-flex justify-content-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">読み込み中...</span>
        </div>
      </div>
    )
  }

  if (!fortune) {
    return (
      <div className="container py-4 text-center">
        <p className="text-muted">鑑定データが見つかりませんでした。</p>
        <button
          type="button"
          className="btn btn-outline-primary btn-sm"
          onClick={() => navigate('/')}
        >
          履歴一覧へ戻る
        </button>
      </div>
    )
  }

  return (
    <div className="container py-3" style={{ maxWidth: '650px' }}>
      {/* 上部ヘッダー・分岐鑑定アクション */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <button
          type="button"
          className="btn btn-outline-secondary btn-sm"
          onClick={() => navigate('/')}
        >
          ← 履歴へ戻る
        </button>

        <button
          type="button"
          className="btn btn-outline-primary btn-sm fw-bold"
          onClick={() => navigate(`/divination/new?parentId=${id}`)}
        >
          🔄 この結果から分岐・再鑑定
        </button>
      </div>

      {/* 鑑定メインカード */}
      <div className="card shadow-sm border-0 rounded-3 mb-4">
        <div className="card-header bg-primary text-white py-3">
          <div className="d-flex justify-content-between align-items-center">
            <h2 className="h5 mb-0 fw-bold">{fortune.theme}</h2>
            <small className="opacity-75">
              {fortune.createdAt
                ? new Date(fortune.createdAt).toLocaleDateString()
                : '最新'}
            </small>
          </div>
          <div className="small mt-1 opacity-90">
            相談者: {fortune.userProfile?.name} 様（
            {fortune.userProfile?.birthDate}）
          </div>
        </div>

        <div className="card-body">
          {fortune.parentId && (
            <div className="alert alert-light border py-2 small mb-3">
              前回の鑑定結果を引き継ぎ、比較・変化を分析したレポートです。
            </div>
          )}

          {displayImages.length > 0 && (
            <div className="mb-3">
              <label className="form-label small text-muted fw-bold mb-1">
                登録画像
              </label>
              <div className="d-flex gap-2 overflow-auto py-1">
                {displayImages.map((url, idx) => (
                  <img
                    key={idx}
                    src={url}
                    alt={`鑑定画像${idx + 1}`}
                    className="rounded border"
                    style={{
                      width: '90px',
                      height: '90px',
                      objectFit: 'cover',
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          <label className="form-label small text-muted fw-bold mb-1">
            AI（ChatGPT）による鑑定結果
          </label>
          <div
            className="p-3 bg-light rounded text-dark"
            style={{
              whiteSpace: 'pre-wrap',
              lineHeight: '1.7',
              fontSize: '0.95rem',
            }}
          >
            {fortune.resultText}
          </div>
        </div>
      </div>

      {/* 対話型AIチャット相談エリア */}
      <div className="card shadow-sm border-0 rounded-3 mb-4">
        <div className="card-header bg-white py-3 border-bottom">
          <h3 className="h6 mb-0 fw-bold text-primary">
            💬 AI占い師への追加質問・深掘りチャット
          </h3>
          <small className="text-muted">
            上記の鑑定結果について、気になる点や具体的なアドバイスを質問できます。
          </small>
        </div>

        <div
          className="card-body bg-light"
          style={{ maxHeight: '420px', overflowY: 'auto' }}
        >
          {chatHistory.length === 0 ? (
            <div className="text-center text-muted small py-4">
              まだ質問はありません。下の入力欄から「金運についてもっと詳しく」「今月気をつけるべきことは？」など気軽に質問してみましょう！
            </div>
          ) : (
            <div className="d-flex flex-column gap-3">
              {chatHistory.map((msg, index) => {
                const isUser = msg.role === 'user'
                return (
                  <div
                    key={index}
                    className={`d-flex flex-column ${
                      isUser ? 'align-items-end' : 'align-items-start'
                    }`}
                  >
                    <small className="text-muted mb-1 px-1">
                      {isUser ? 'あなた' : '🔮 AI占い師'}
                    </small>
                    <div
                      className={`p-3 rounded-3 shadow-sm ${
                        isUser
                          ? 'bg-primary text-white'
                          : 'bg-white text-dark border'
                      }`}
                      style={{
                        maxWidth: '85%',
                        whiteSpace: 'pre-wrap',
                        fontSize: '0.92rem',
                        lineHeight: '1.6',
                      }}
                    >
                      {msg.text}
                    </div>
                  </div>
                )
              })}

              {sending && (
                <div className="d-flex align-items-center gap-2 text-muted small">
                  <div
                    className="spinner-grow spinner-grow-sm text-primary"
                    role="status"
                  />
                  <span>AI占い師が鑑定結果を踏まえて回答を作成中...</span>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          )}
        </div>

        {/* チャット入力フォーム */}
        <div className="card-footer bg-white p-2">
          <form onSubmit={handleSendMessage} className="d-flex gap-2">
            <input
              type="text"
              className="form-control"
              placeholder="質問を入力してください..."
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              disabled={sending}
            />
            <button
              type="submit"
              className="btn btn-primary px-3 fw-bold flex-shrink-0"
              disabled={sending || !inputMessage.trim()}
            >
              送信
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}