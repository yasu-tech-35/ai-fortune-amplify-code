import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { signOut, fetchUserAttributes } from 'aws-amplify/auth'
import { remove } from 'aws-amplify/storage'
import { client } from '../amplify'

export default function Dashboard() {
  const navigate = useNavigate()

  const [userEmail, setUserEmail] = useState('')
  const [fortunes, setFortunes] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedTheme, setSelectedTheme] = useState('すべて')

  // ログインユーザー情報と過去の鑑定履歴一覧を DynamoDB から取得
  useEffect(() => {
    let isMounted = true

    async function loadDashboardData() {
      try {
        // 1. ログイン中のメールアドレス取得
        const attributes = await fetchUserAttributes()
        if (isMounted) {
          setUserEmail(attributes.email || '')
        }

        // 2. 鑑定履歴の一覧取得（allow.owner() により自分のデータのみ取得）
        const { data: items, errors } = await client.models.Fortune.list()

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        if (isMounted && items) {
          // 文字列で返された JSON フィールドをパースし、作成日時の新しい順（降順）にソート
          const formatted = items
            .map((item) => ({
              ...item,
              userProfile:
                typeof item.userProfile === 'string'
                  ? JSON.parse(item.userProfile)
                  : item.userProfile || {},
              chatHistory:
                typeof item.chatHistory === 'string'
                  ? JSON.parse(item.chatHistory)
                  : Array.isArray(item.chatHistory)
                  ? item.chatHistory
                  : [],
            }))
            .sort(
              (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
            )

          setFortunes(formatted)
        }
      } catch (err) {
        console.error('履歴一覧取得エラー:', err)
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

  // 鑑定履歴の削除処理
  const handleDelete = async (e, targetFortune) => {
    e.preventDefault() // Link の画面遷移を防止
    e.stopPropagation()

    if (
      !window.confirm(
        'この鑑定履歴とチャット記録を削除しますか？（元に戻せません）'
      )
    ) {
      return
    }

    try {
      // Amazon S3 に保存されている画像パスがあればあわせて削除（失敗しても DB 削除は続行）
      if (targetFortune.imageUrls && targetFortune.imageUrls.length > 0) {
        for (const pathOrBase64 of targetFortune.imageUrls) {
          if (
            typeof pathOrBase64 === 'string' &&
            !pathOrBase64.startsWith('data:')
          ) {
            try {
              await remove({ path: pathOrBase64 })
            } catch (s3Err) {
              console.warn('S3画像削除スキップ:', s3Err)
            }
          }
        }
      }

      const { errors } = await client.models.Fortune.delete({
        id: targetFortune.id,
      })

      if (errors && errors.length > 0) {
        throw new Error(errors[0].message)
      }

      // 画面上のリストからも即時除外
      setFortunes((prev) => prev.filter((item) => item.id !== targetFortune.id))
    } catch (err) {
      console.error('削除エラー:', err)
      alert('削除に失敗しました: ' + err.message)
    }
  }

  // テーマおよびキーワードによるフィルタリング
  const filteredFortunes = fortunes.filter((item) => {
    const matchesTheme =
      selectedTheme === 'すべて' || item.theme === selectedTheme
    const q = searchQuery.trim().toLowerCase()
    const matchesQuery =
      !q ||
      (item.theme && item.theme.toLowerCase().includes(q)) ||
      (item.userProfile?.name &&
        item.userProfile.name.toLowerCase().includes(q)) ||
      (item.resultText && item.resultText.toLowerCase().includes(q))
    return matchesTheme && matchesQuery
  })

  // テーマフィルターボタン一覧
  const themeOptions = [
    'すべて',
    '総合運',
    '手相鑑定',
    '顔相鑑定',
    '恋愛・相性運',
    '仕事・金運',
  ]

  if (loading) {
    return (
      <div className="d-flex justify-content-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">読み込み中...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="container py-3" style={{ maxWidth: '680px' }}>
      {/* ヘッダー */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h2 className="h4 mb-0 fw-bold">🔮 過去の占い履歴</h2>
          <small className="text-muted">{userEmail}</small>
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

      {/* 検索バー & テーマフィルター */}
      <div className="card p-2 shadow-sm border-0 rounded-3 mb-3 bg-white">
        <input
          type="text"
          className="form-control form-control-sm mb-2"
          placeholder="🔍 相談者名・テーマ・鑑定キーワードで検索..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <div className="d-flex gap-1 overflow-auto pb-1">
          {themeOptions.map((t) => (
            <button
              key={t}
              type="button"
              className={`btn btn-sm flex-shrink-0 ${
                selectedTheme === t ? 'btn-primary' : 'btn-outline-secondary'
              }`}
              style={{ fontSize: '0.78rem' }}
              onClick={() => setSelectedTheme(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* 履歴リスト表示 */}
      {filteredFortunes.length === 0 ? (
        <div className="alert alert-light border text-center py-5 rounded-3 shadow-sm">
          <p className="text-muted mb-3">
            {fortunes.length === 0
              ? 'まだ占い鑑定の履歴がありません。'
              : '条件に一致する鑑定履歴が見つかりませんでした。'}
          </p>
          {fortunes.length === 0 ? (
            <Link to="/divination/new" className="btn btn-primary fw-bold">
              最初のAI占いを始める
            </Link>
          ) : (
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => {
                setSearchQuery('')
                setSelectedTheme('すべて')
              }}
            >
              検索条件をリセット
            </button>
          )}
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {filteredFortunes.map((item) => {
            const dateStr = item.createdAt
              ? new Date(item.createdAt).toLocaleString([], {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : ''
            const chatCount = Array.isArray(item.chatHistory)
              ? item.chatHistory.length
              : 0

            return (
              <Link
                key={item.id}
                to={`/divination/${item.id}`}
                className="card shadow-sm border-0 rounded-3 text-decoration-none text-dark"
              >
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-start mb-1">
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <span className="badge bg-primary">{item.theme}</span>
                      {item.parentId && (
                        <span className="badge bg-info text-dark">
                          🔄 派生・比較
                        </span>
                      )}
                      {chatCount > 0 && (
                        <span className="badge bg-light text-secondary border">
                          💬 チャット {Math.floor(chatCount / 2)}往復
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="btn btn-link text-danger p-0 text-decoration-none small"
                      title="履歴を削除"
                      onClick={(e) => handleDelete(e, item)}
                    >
                      削除
                    </button>
                  </div>

                  <div className="fw-bold small text-secondary mb-1">
                    相談者: {item.userProfile?.name} 様{' '}
                    <span className="fw-normal text-muted ms-2">{dateStr}</span>
                  </div>

                  {/* 鑑定本文の冒頭プレビュー */}
                  <p
                    className="card-text text-muted small mb-0"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.resultText}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}