import React, { useState, useEffect } from 'react'
import { client } from '../amplify'

export default function PromptSettings() {
  const [promptId, setPromptId] = useState(null) // 保存済みレコードのID（未作成時はnull）
  const [correctionPrompt, setCorrectionPrompt] = useState('')
  const [fortunePrompt, setFortunePrompt] = useState('')
  const [lastUpdated, setLastUpdated] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })

  // コンポーネントマウント時に保存済みプロンプトを DynamoDB から読み込む
  useEffect(() => {
    let isMounted = true

    async function loadPrompts() {
      try {
        const { data: items, errors } = await client.models.CustomPrompt.list()

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        if (isMounted && items && items.length > 0) {
          const sorted = [...items].sort(
            (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
          )
          const existing = sorted[0]
          setPromptId(existing.id)
          setCorrectionPrompt(existing.correctionPrompt || '')
          setFortunePrompt(existing.fortunePrompt || '')
          if (existing.updatedAt) {
            setLastUpdated(new Date(existing.updatedAt).toLocaleString())
          }
        }
      } catch (err) {
        console.error('プロンプト読み込みエラー:', err)
        if (isMounted) {
          setMessage({
            type: 'danger',
            text: 'プロンプトデータの読み込みに失敗しました: ' + err.message,
          })
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadPrompts()

    return () => {
      isMounted = false
    }
  }, [])

  // 保存処理（初回は create、2回目以降は update）
  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setMessage({ type: '', text: '' })

    try {
      if (promptId) {
        const { data: updated, errors } =
          await client.models.CustomPrompt.update({
            id: promptId,
            correctionPrompt: correctionPrompt || '',
            fortunePrompt: fortunePrompt || '',
          })

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        if (updated) {
          setPromptId(updated.id)
          if (updated.updatedAt) {
            setLastUpdated(new Date(updated.updatedAt).toLocaleString())
          }
        }
      } else {
        const { data: created, errors } =
          await client.models.CustomPrompt.create({
            correctionPrompt: correctionPrompt || '',
            fortunePrompt: fortunePrompt || '',
          })

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        if (created) {
          setPromptId(created.id)
          if (created.updatedAt) {
            setLastUpdated(new Date(created.updatedAt).toLocaleString())
          }
        }
      }

      setMessage({ type: 'success', text: 'プロンプト設定を保存しました！' })
    } catch (err) {
      console.error('プロンプト保存エラー:', err)
      setMessage({
        type: 'danger',
        text: '保存に失敗しました: ' + err.message,
      })
    } finally {
      setSaving(false)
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

  return (
    <div className="container py-3" style={{ maxWidth: '650px' }}>
      <div className="d-flex justify-content-between align-items-center mb-2">
        <h2 className="h4 mb-0 fw-bold">⚙️ プロンプト管理設定</h2>
        {lastUpdated && (
          <small className="text-muted">最終更新: {lastUpdated}</small>
        )}
      </div>

      <p className="text-muted small mb-4">
        基本の本格手相・総合占いプロンプトに加えて、独自の用語補正ルールや好みの占い師の口調・占術指定を追加できます（空欄のままでも標準の10項目詳細鑑定が動作します）。
      </p>

      {message.text && (
        <div
          className={`alert alert-${message.type} py-2 small mb-3`}
          role="alert"
        >
          {message.text}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="card p-3 shadow-sm border-0 rounded-3"
      >
        {/* 用語・正誤補正プロンプト */}
        <div className="mb-4">
          <label className="form-label fw-bold text-dark mb-1">
            用語・解釈補正プロンプト（最優先ルール）
          </label>
          <div className="form-text text-muted mb-2 small">
            AIが混同しやすい線の定義や、流派の指定・断定を避けるための追加補正ルールを記述します。
          </div>
          <textarea
            className="form-control font-monospace"
            rows={4}
            value={correctionPrompt}
            onChange={(e) => setCorrectionPrompt(e.target.value)}
            placeholder="例: 西洋手相術をベースに鑑定すること。覇王線は運命線・太陽線・財運線の3本が一点または近接して合流している場合のみ『兆候あり』と判定し、単独の線と混同しないこと。"
          />
        </div>

        {/* 占い実行基本プロンプト */}
        <div className="mb-4">
          <label className="form-label fw-bold text-dark mb-1">
            追加の占い師ペルソナ・占術指定（任意）
          </label>
          <div className="form-text text-muted mb-2 small">
            生年月日と組み合わせる占術（西洋占星術・四柱推命・数秘術など）や、語り口のトーンを追加指示できます。
          </div>
          <textarea
            className="form-control font-monospace"
            rows={6}
            value={fortunePrompt}
            onChange={(e) => setFortunePrompt(e.target.value)}
            placeholder="例: 生年月日からは西洋占星術（太陽星座）と数秘術（ライフパスナンバー）を用いて分析し、優しく背中を押す丁寧な敬語で鑑定結果を伝えてください。"
          />
        </div>

        <button
          type="submit"
          className="btn btn-primary w-100 py-2 fw-bold"
          disabled={saving}
        >
          {saving ? '保存中...' : '設定を保存する'}
        </button>
      </form>
    </div>
  )
}