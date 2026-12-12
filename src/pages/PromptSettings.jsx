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
        // allow.owner() によりログインユーザー自身のデータのみ取得される
        const { data: items, errors } = await client.models.CustomPrompt.list()

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        // 既に保存済みの設定があれば最新（または最初の1件）をフォームに反映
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
        // 既存レコードの更新（update）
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
        // 新規レコードの作成（create）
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
        AI（ChatGPT）が占いを行う際の基本指示や、用語・誤解を補正するためのルールを自由に設定できます。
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
            用語・解釈補正プロンプト
          </label>
          <div className="form-text text-muted mb-2 small">
            AIが混同しやすい用語の定義や、間違った出力・解釈を制限するための補正ルールを記述します。
          </div>
          <textarea
            className="form-control font-monospace"
            rows={4}
            value={correctionPrompt}
            onChange={(e) => setCorrectionPrompt(e.target.value)}
            placeholder="例: 「手相」の感情線と知能線を混同しないこと。専門用語（運命線、太陽線など）を使う場合は、初心者にも分かりやすい言葉で補足説明を加えてください。"
          />
        </div>

        {/* 占い実行基本プロンプト */}
        <div className="mb-4">
          <label className="form-label fw-bold text-dark mb-1">
            占い実行基本プロンプト（システム指示）
          </label>
          <div className="form-text text-muted mb-2 small">
            占い師としてのペルソナ（人格・話し方・トーン）や、鑑定結果の出力フォーマットを指示します。
          </div>
          <textarea
            className="form-control font-monospace"
            rows={6}
            value={fortunePrompt}
            onChange={(e) => setFortunePrompt(e.target.value)}
            placeholder="例: あなたは思慮深く温かみのあるプロの占い師です。相談者の生年月日・出生時間・画像から総合的な運勢を分析し、励ましと具体的なアドバイスを添えて回答してください。"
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