import React, { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getCurrentUser } from 'aws-amplify/auth'
import { client, saveImage } from '../amplify'
import { runFortuneTelling } from '../services/chatgpt'

export default function DivinationNew() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const parentId = searchParams.get('parentId')

  const [theme, setTheme] = useState('総合運')
  const [profile, setProfile] = useState({
    name: '',
    birthDate: '',
    birthTime: '',
    gender: '未回答',
  })
  const [files, setFiles] = useState([])
  const [previews, setPreviews] = useState([])
  const [parentFortune, setParentFortune] = useState(null)
  const [loading, setLoading] = useState(false)

  // 生成した ObjectURL をアンマウント時にまとめて解放するための参照
  const previewsRef = useRef([])
  previewsRef.current = previews

  // 環境変数から Amazon S3 利用フラグを取得（true: Amazon S3 / false: Base64）
  const useS3Storage = import.meta.env.VITE_USE_PAID_STORAGE === 'true'

  // コンポーネント破棄時にプレビュー用 ObjectURL のメモリを解放
  useEffect(() => {
    return () => {
      previewsRef.current.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  // parentId がある場合、DynamoDB から前回の鑑定データ・プロフィールを読み込む
  useEffect(() => {
    let isMounted = true

    async function loadParent() {
      if (!parentId) return
      try {
        const { data: item, errors } = await client.models.Fortune.get({
          id: parentId,
        })

        if (errors && errors.length > 0) {
          throw new Error(errors[0].message)
        }

        if (isMounted && item) {
          setParentFortune(item)
          if (item.userProfile) {
            const parsedProfile =
              typeof item.userProfile === 'string'
                ? JSON.parse(item.userProfile)
                : item.userProfile
            setProfile({
              name: parsedProfile.name || '',
              birthDate: parsedProfile.birthDate || '',
              birthTime: parsedProfile.birthTime || '',
              gender: parsedProfile.gender || '未回答',
            })
          }
        }
      } catch (err) {
        console.error('親データ読み込みエラー:', err)
      }
    }

    loadParent()

    return () => {
      isMounted = false
    }
  }, [parentId])

  // 【修正】ChatGPT API 対応画像形式（JPEG / PNG / WEBP / GIF）のみを許可するハンドラ
  const handleFileChange = (e) => {
    const selectedFiles = Array.from(e.target.files || [])
    if (selectedFiles.length === 0) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    const validFiles = selectedFiles.filter((file) =>
      allowedTypes.includes(file.type)
    )

    if (validFiles.length !== selectedFiles.length) {
      alert(
        'JPEG (.jpg)、PNG (.png)、WEBP、GIF 形式の画像のみ選択できます。（iPhoneのHEIC形式などは非対応です）'
      )
    }

    if (validFiles.length === 0) {
      e.target.value = ''
      return
    }

    const addedPreviews = validFiles.map((file) => URL.createObjectURL(file))
    setFiles((prev) => [...prev, ...validFiles])
    setPreviews((prev) => [...prev, ...addedPreviews])

    e.target.value = ''
  }

  const handleRemoveImage = (index) => {
    const targetUrl = previews[index]
    if (targetUrl) {
      URL.revokeObjectURL(targetUrl)
    }
    setFiles((prev) => prev.filter((_, i) => i !== index))
    setPreviews((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    try {
      await getCurrentUser()
    } catch {
      alert('ログインが必要です！')
      navigate('/login')
      return
    }

    setLoading(true)

    try {
      // 1. カスタムプロンプト設定の読み込み（AWS Amplify Data / DynamoDB）
      const { data: promptItems } = await client.models.CustomPrompt.list()
      const sortedPrompts = [...(promptItems || [])].sort(
        (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
      )
      const promptData = sortedPrompts.length > 0 ? sortedPrompts[0] : {}

      // 2. 画像の保存処理（Base64 または Amazon S3）
      const imageUrls = []
      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const ext = file.name.split('.').pop() || 'jpg'
        const fileName = `${Date.now()}_${i}.${ext}`
        const pathOrBase64 = await saveImage(file, fileName, useS3Storage)
        imageUrls.push(pathOrBase64)
      }

      // 3. ChatGPT API による鑑定実行
      const resultText = await runFortuneTelling({
        theme,
        profile,
        images: files,
        fortunePrompt: promptData.fortunePrompt,
        correctionPrompt: promptData.correctionPrompt,
        previousResult: parentFortune ? parentFortune.resultText : null,
      })

      // 4. DynamoDB（Fortune モデル）への結果保存
      const { data: createdFortune, errors } =
        await client.models.Fortune.create({
          theme,
          userProfile: JSON.stringify(profile),
          imageUrls,
          resultText,
          parentId: parentId || null,
          chatHistory: JSON.stringify([]),
        })

      if (errors && errors.length > 0) {
        throw new Error(errors[0].message)
      }

      if (!createdFortune?.id) {
        throw new Error('鑑定結果の保存IDが取得できませんでした。')
      }

      // 5. 生成された結果詳細画面へ自動遷移
      navigate(`/divination/${createdFortune.id}`)
    } catch (err) {
      console.error('鑑定処理エラー:', err)
      alert('鑑定中にエラーが発生しました: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="container py-3" style={{ maxWidth: '600px' }}>
      <h2 className="h4 mb-3 fw-bold">
        {parentId ? '🔄 比較・派生鑑定の実行' : '🔮 新規占い鑑定'}
      </h2>

      {parentFortune && (
        <div className="alert alert-info py-2 small mb-3" role="alert">
          前回の「<strong>{parentFortune.theme}</strong>」の鑑定結果を引き継ぎ、新しい画像・情報と比較分析します。
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="card p-3 shadow-sm border-0 rounded-3"
      >
        <div className="mb-3">
          <label className="form-label fw-bold small">鑑定テーマ</label>
          <select
            className="form-select"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
          >
            <option value="総合運">総合運</option>
            <option value="手相鑑定">手相鑑定</option>
            <option value="顔相鑑定">顔相鑑定</option>
            <option value="恋愛・相性運">恋愛・相性運</option>
            <option value="仕事・金運">仕事・金運</option>
          </select>
        </div>

        <div className="mb-3">
          <label className="form-label fw-bold small">
            氏名 / ニックネーム
          </label>
          <input
            type="text"
            className="form-control"
            required
            placeholder="例: 山田 太郎"
            value={profile.name}
            onChange={(e) =>
              setProfile({ ...profile, name: e.target.value })
            }
          />
        </div>

        <div className="row g-2 mb-3">
          <div className="col-6">
            <label className="form-label fw-bold small">生年月日</label>
            <input
              type="date"
              className="form-control"
              required
              value={profile.birthDate}
              onChange={(e) =>
                setProfile({ ...profile, birthDate: e.target.value })
              }
            />
          </div>
          <div className="col-6">
            <label className="form-label fw-bold small">出生時間（任意）</label>
            <input
              type="time"
              className="form-control"
              value={profile.birthTime}
              onChange={(e) =>
                setProfile({ ...profile, birthTime: e.target.value })
              }
            />
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label fw-bold small">性別（任意）</label>
          <select
            className="form-select"
            value={profile.gender}
            onChange={(e) =>
              setProfile({ ...profile, gender: e.target.value })
            }
          >
            <option value="未回答">未回答 / 指定しない</option>
            <option value="女性">女性</option>
            <option value="男性">男性</option>
            <option value="その他">その他</option>
          </select>
        </div>

        <div className="mb-4">
          <label className="form-label fw-bold small">
            鑑定用画像（手相・顔・スクショ等）
          </label>
          {/* 【修正】accept 属性を対応フォーマット（JPEG / PNG / WEBP / GIF）に限定 */}
          <input
            type="file"
            className="form-control mb-2"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            onChange={handleFileChange}
          />
          <div className="form-text small text-muted mb-2">
            ※JPEG (.jpg) / PNG (.png) 形式の画像を複数枚選択できます。
          </div>

          {previews.length > 0 && (
            <div className="d-flex gap-2 overflow-auto py-2">
              {previews.map((src, index) => (
                <div
                  key={src}
                  className="position-relative flex-shrink-0"
                >
                  <img
                    src={src}
                    alt={`プレビュー ${index + 1}`}
                    className="rounded border"
                    style={{
                      width: '80px',
                      height: '80px',
                      objectFit: 'cover',
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-danger btn-sm position-absolute top-0 end-0 p-0 rounded-circle d-flex align-items-center justify-content-center"
                    style={{
                      width: '20px',
                      height: '20px',
                      transform: 'translate(30%, -30%)',
                    }}
                    onClick={() => handleRemoveImage(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          className="btn btn-primary w-100 py-2 fw-bold"
          disabled={loading}
        >
          {loading ? 'ChatGPTが鑑定中...' : 'AI占い鑑定を実行する'}
        </button>
      </form>
    </div>
  )
}