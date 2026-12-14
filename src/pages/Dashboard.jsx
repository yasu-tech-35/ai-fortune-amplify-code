import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { signOut, fetchUserAttributes } from 'aws-amplify/auth'
import { client, deleteImage } from '../amplify'

export default function Dashboard() {
  const navigate = useNavigate()

  const [userEmail, setUserEmail] = useState('')
  const [fortunes, setFortunes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // 絞り込み・検索用の State
  const [selectedTheme, setSelectedTheme] = useState('すべて')
  const [searchKeyword, setSearchKeyword] = useState('')

  // ログインユーザー情報と過去の占い履歴一覧を取得
  useEffect(() => {
    let isMounted = true

    async function loadDashboardData() {
      setLoading(true)
      setError('')

      try {
        // 1. ログイン中ユーザーのメールアドレス取得
        const attributes = await fetchUserAttributes()
        if (isMounted) {
          setUserEmail(attributes.email || '')
        }

        // 2. DynamoDB からログインユーザーの鑑定一覧を取得
        const { data: items, errors } = await client.models.Fortune.list()

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        if (isMounted && items) {
          // JSON フィールドを安全にパースし、作成日時（createdAt）の新しい順にソート
          const normalized = items.map((item) => {
            const parsedProfile =
              typeof item.userProfile === 'string'
                ? JSON.parse(item.userProfile)
                : item.userProfile || {}

            let parsedChat = []
            if (item.chatHistory) {
              parsedChat =
                typeof item.chatHistory === 'string'
                  ? JSON.parse(item.chatHistory)
                  : item.chatHistory
            }

            return {
              ...item,
              userProfile: parsedProfile,
              chatHistory: Array.isArray(parsedChat) ? parsedChat : [],
            }
          })

          const sorted = normalized.sort(
            (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
          )

          setFortunes(sorted)
        }
      } catch (err) {
        console.error('ダッシュボード読み込みエラー:', err)
        if (isMounted) {
          setError('履歴データの読み込みに失敗しました: ' + err.message)
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadDashboardData()

    return () => {
      isMounted = false
    }
  }, [])

  // ログアウト処理
  const handleLogout = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (err) {
      console.error('ログアウトエラー:', err)
    }
  }

  // 履歴レコードと関連 S3 画像の削除処理
  const handleDelete = async (e, targetFortune) => {
    e.preventDefault() // Link 遷移を防止
    e.stopPropagation()

    const confirmDelete = window.confirm(
      `「${targetFortune.userProfile?.name || '相談者'} 様（${targetFortune.theme}）」の鑑定履歴を削除しますか？\n※削除すると元に戻せません。`
    )
    if (!confirmDelete) return

    try {
      // 1. S3 ストレージに保存された画像がある場合は先にクリーンアップ
      if (targetFortune.imageUrls && targetFortune.imageUrls.length > 0) {
        await Promise.all(
          targetFortune.imageUrls.map((rawUrl) => deleteImage(rawUrl))
        )
      }

      // 2. DynamoDB から鑑定レコードを削除
      const { errors } = await client.models.Fortune.delete({
        id: targetFortune.id,
      })

      if (errors && errors.length > 0) {
        throw new Error(errors[0].message)
      }

      // 3. 画面上のリストから即座に除外
      setFortunes((prev) =>
        prev.filter((item) => item.id !== targetFortune.id)
      )
    } catch (err) {
      console.error('履歴削除エラー:', err)
      alert('履歴の削除に失敗しました: ' + err.message)
    }
  }

  // テーマ絞り込み＆キーワード検索によるフィルタリング
  const filteredFortunes = fortunes.filter((item) => {
    const matchesTheme =
      selectedTheme === 'すべて' || item.theme === selectedTheme

    const keyword = searchKeyword.trim().toLowerCase()
    if (!keyword) return matchesTheme

    const nameMatch = (item.userProfile?.name || '')
      .toLowerCase()
      .includes(keyword)
    const resultMatch = (item.resultText || '')
      .toLowerCase()
      .includes(keyword)
    const themeMatch = (item.theme || '').toLowerCase().includes(keyword)

    return matchesTheme && (nameMatch || resultMatch || themeMatch)
  })

  return (
    <div className="container py-3" style={{ maxWidth: '720px' }}>
      {/* ヘッダー：タイトル・新規占いボタン・ログアウト */}
      <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
        <div>
          <h2 className="h4 mb-0 fw-bold">🔮 過去の占い履歴</h2>
          {userEmail && (
            <small className="text-muted">ログイン中: {userEmail}</small>
          )}
        </div>
        <div className="d-flex gap-2">
          <Link to="/divination/new" className="btn btn-primary btn-sm fw-bold">
            + 新規占い
          </Link>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            onClick={handleLogout}
          >
            ログアウト
          </button>
        </div>
      </div>

      {/* 絞り込み・キーワード検索バー */}
      <div className="card p-3 mb-3 shadow-sm border-0 rounded-3 bg-light">
        <div className="row g-2">
          <div className="col-sm-4">
            <select
              className="form-select form-select-sm"
              aria-label="鑑定テーマ絞り込み"
              value={selectedTheme}
              onChange={(e) => setSelectedTheme(e.target.value)}
            >
              <option value="すべて">すべてのテーマ</option>
              <option value="総合運">総合運</option>
              <option value="手相鑑定">手相鑑定</option>
              <option value="顔相鑑定">顔相鑑定</option>
              <option value="恋愛・相性運">恋愛・相性運</option>
              <option value="仕事・金運">仕事・金運</option>
            </select>
          </div>
          <div className="col-sm-8">
            <input
              type="text"
              className="form-control form-control-sm"
              placeholder="相談者名や鑑定キーワード（例: 太陽線、転職）で検索..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger py-2 small" role="alert">
          {error}
        </div>
      )}

      {/* 履歴一覧の表示エリア */}
      {loading ? (
        <div className="d-flex justify-content-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">読み込み中...</span>
          </div>
        </div>
      ) : filteredFortunes.length === 0 ? (
        <div className="card p-4 text-center border-0 shadow-sm rounded-3">
          <p className="text-muted mb-3">
            {fortunes.length === 0
              ? 'まだ占い鑑定の履歴がありません。最初の占いを試してみましょう！'
              : '条件に一致する鑑定履歴が見つかりませんでした。'}
          </p>
          {fortunes.length === 0 && (
            <div>
              <Link to="/divination/new" className="btn btn-primary btn-sm">
                🔮 最初のAI占い鑑定を始める
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {filteredFortunes.map((item) => {
            // 結果テキストの先頭約90文字をプレビュー用に抽出
            const previewText = (item.resultText || '')
              .replace(/\n+/g, ' ')
              .slice(0, 90)

            const imageCount = (item.imageUrls || []).filter(Boolean).length
            const chatCount = (item.chatHistory || []).length

            return (
              <Link
                key={item.id}
                to={`/divination/${item.id}`}
                className="card p-3 shadow-sm border-0 rounded-3 text-decoration-none text-dark"
              >
                <div className="d-flex justify-content-between align-items-start mb-1">
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <span className="badge bg-primary">{item.theme}</span>
                    {item.parentId && (
                      <span className="badge bg-info text-dark">
                        🔄 比較・派生
                      </span>
                    )}
                    {imageCount > 0 && (
                      <span className="badge bg-secondary">
                        📷 画像{imageCount}枚
                      </span>
                    )}
                    {chatCount > 0 && (
                      <span className="badge bg-success">
                        💬 質問{Math.floor(chatCount / 2)}件
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm py-0 px-2"
                    style={{ fontSize: '0.78rem' }}
                    onClick={(e) => handleDelete(e, item)}
                  >
                    削除
                  </button>
                </div>

                <div className="d-flex justify-content-between align-items-center mb-1">
                  <h3 className="h6 mb-0 fw-bold">
                    {item.userProfile?.name || '名称未設定'} 様
                  </h3>
                  <small className="text-muted">
                    {item.createdAt
                      ? new Date(item.createdAt).toLocaleDateString()
                      : ''}
                  </small>
                </div>

                <p
                  className="text-muted small mb-0"
                  style={{ lineHeight: '1.5' }}
                >
                  {previewText}
                  {(item.resultText || '').length > 90 ? '...' : ''}
                </p>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}