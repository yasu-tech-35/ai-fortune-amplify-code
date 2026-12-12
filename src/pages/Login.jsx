import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  signIn,
  signUp,
  confirmSignUp,
  resendSignUpCode,
  getCurrentUser,
} from 'aws-amplify/auth'

export default function Login() {
  const navigate = useNavigate()

  // 'login'（ログイン） / 'register'（新規登録） / 'confirm'（確認コード入力）の状態管理
  const [authMode, setAuthMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmationCode, setConfirmationCode] = useState('')
  const [error, setError] = useState('')
  const [infoMessage, setInfoMessage] = useState('')
  const [loading, setLoading] = useState(false)

  // すでにログイン済みの場合はダッシュボード（/）へ自動リダイレクト
  useEffect(() => {
    async function checkAlreadySignedIn() {
      try {
        await getCurrentUser()
        navigate('/', { replace: true })
      } catch {
        // 未ログインの場合はそのままログイン画面を表示
      }
    }
    checkAlreadySignedIn()
  }, [navigate])

  // 確認コードの再送信ハンドラ
  const handleResendCode = async () => {
    if (!email) {
      setError('確認コードを再送するメールアドレスを入力してください。')
      return
    }
    setError('')
    setInfoMessage('')
    setLoading(true)
    try {
      await resendSignUpCode({ username: email.trim() })
      setInfoMessage(
        `${email.trim()} 宛に6桁の確認コードを再送信しました。メールボックスをご確認ください。`
      )
    } catch (err) {
      console.error('確認コード再送エラー:', err)
      setError('確認コードの再送信に失敗しました: ' + (err.message || err.name))
    } finally {
      setLoading(false)
    }
  }

  // ログイン・新規登録・確認コード送信のハンドラ
  const handleAuth = async (e) => {
    e.preventDefault()
    setError('')
    setInfoMessage('')
    setLoading(true)

    const trimmedEmail = email.trim()

    try {
      if (authMode === 'register') {
        // 1. 新規アカウント作成（Amazon Cognito）
        const { nextStep } = await signUp({
          username: trimmedEmail,
          password,
          options: {
            userAttributes: {
              email: trimmedEmail,
            },
          },
        })

        // メール確認コードの入力が必要な場合
        if (nextStep.signUpStep === 'CONFIRM_SIGN_UP') {
          setAuthMode('confirm')
          setInfoMessage(
            `${trimmedEmail} 宛に6桁の確認コードを送信しました。メールを確認してコードを入力してください。`
          )
        } else {
          // 確認不要で完了した場合はそのままログインへ
          await signIn({ username: trimmedEmail, password })
          navigate('/', { replace: true })
        }
      } else if (authMode === 'confirm') {
        // 2. メールに届いた6桁の確認コードを検証
        await confirmSignUp({
          username: trimmedEmail,
          confirmationCode: confirmationCode.trim(),
        })

        // 本人確認完了後、パスワードが入力されていれば自動ログインを実行
        if (password) {
          await signIn({ username: trimmedEmail, password })
          navigate('/', { replace: true })
        } else {
          setAuthMode('login')
          setConfirmationCode('')
          setInfoMessage(
            'メールアドレスの認証が完了しました！パスワードを入力してログインしてください。'
          )
        }
      } else {
        // 3. 既存ユーザーのログイン
        const { isSignedIn, nextStep } = await signIn({
          username: trimmedEmail,
          password,
        })

        if (isSignedIn) {
          navigate('/', { replace: true }) // 成功したらダッシュボードへ遷移
        } else if (nextStep?.signInStep === 'CONFIRM_SIGN_UP') {
          // メール未確認アカウントだった場合は確認コード入力画面へ切り替え
          await resendSignUpCode({ username: trimmedEmail })
          setAuthMode('confirm')
          setInfoMessage(
            'メールアドレスの確認が完了していません。新しい確認コードを送信しましたので入力してください。'
          )
        }
      }
    } catch (err) {
      console.error('認証エラー:', err)
      // エラー内容に応じたわかりやすい日本語メッセージの表示
      if (err.name === 'UsernameExistsException') {
        setError(
          'このメールアドレスは既に登録されています。ログイン画面からサインインしてください。'
        )
      } else if (
        err.name === 'NotAuthorizedException' ||
        err.name === 'UserNotFoundException'
      ) {
        setError('メールアドレスまたはパスワードが正しくありません。')
      } else if (err.name === 'InvalidPasswordException') {
        setError(
          'パスワードは8文字以上で、大文字・小文字・数字・記号（!@#$など）をそれぞれ1文字以上含めてください。'
        )
      } else if (err.name === 'CodeMismatchException') {
        setError(
          '確認コードが一致しません。メールに記載された6桁の数字を再度ご確認ください。'
        )
      } else if (err.name === 'ExpiredCodeException') {
        setError(
          '確認コードの有効期限が切れています。「確認コードを再送信する」から新しいコードを取得してください。'
        )
      } else if (err.name === 'UserNotConfirmedException') {
        setError(
          'メールアドレスの確認が完了していません。確認コードを入力してください。'
        )
        setAuthMode('confirm')
      } else if (err.name === 'UserAlreadyAuthenticatedException') {
        navigate('/', { replace: true })
      } else {
        setError('認証に失敗しました: ' + (err.message || err.name))
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="container py-5" style={{ maxWidth: '420px' }}>
      <div className="card p-4 shadow-sm border-0 rounded-3">
        <h2 className="text-center h4 mb-3 fw-bold text-primary">
          AI占いアプリ
        </h2>
        <h3 className="text-center h6 mb-4 text-muted">
          {authMode === 'register'
            ? '新規アカウント登録'
            : authMode === 'confirm'
            ? 'メール確認コードの入力'
            : 'ログイン'}
        </h3>

        {error && (
          <div className="alert alert-danger py-2 small" role="alert">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="alert alert-info py-2 small" role="alert">
            {infoMessage}
          </div>
        )}

        <form onSubmit={handleAuth}>
          {/* メールアドレス入力欄 */}
          <div className="mb-3">
            <label className="form-label small fw-bold">メールアドレス</label>
            <input
              type="email"
              className="form-control"
              required
              autoComplete="email"
              disabled={authMode === 'confirm'}
              placeholder="example@mail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {/* パスワード入力欄（確認コード入力時は非表示） */}
          {authMode !== 'confirm' && (
            <div className="mb-3">
              <label className="form-label small fw-bold">パスワード</label>
              <input
                type="password"
                className="form-control"
                required
                autoComplete={
                  authMode === 'register' ? 'new-password' : 'current-password'
                }
                placeholder="8文字以上（大小英字・数字・記号を含む）"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {authMode === 'register' && (
                <div className="form-text small text-muted">
                  ※例: <code>Fortune123!</code> のように大文字・小文字・数字・記号を含めてください。
                </div>
              )}
            </div>
          )}

          {/* 確認コード入力欄（新規登録直後・未確認時のみ表示） */}
          {authMode === 'confirm' && (
            <div className="mb-3">
              <label className="form-label small fw-bold">
                6桁の確認コード
              </label>
              <input
                type="text"
                inputMode="numeric"
                className="form-control text-center fs-5"
                required
                maxLength={6}
                placeholder="123456"
                value={confirmationCode}
                onChange={(e) => setConfirmationCode(e.target.value)}
              />
              <div className="text-end mt-1">
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none"
                  disabled={loading}
                  onClick={handleResendCode}
                >
                  確認コードを再送信する
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary w-100 py-2 mb-3 fw-bold"
            disabled={loading}
          >
            {loading
              ? '処理中...'
              : authMode === 'register'
              ? '登録して確認コードを受け取る'
              : authMode === 'confirm'
              ? '認証を完了してログイン'
              : 'ログイン'}
          </button>
        </form>

        {/* モード切り替えリンク */}
        <div className="text-center mt-2">
          {authMode === 'confirm' ? (
            <button
              type="button"
              className="btn btn-link btn-sm text-decoration-none"
              onClick={() => {
                setAuthMode('login')
                setError('')
                setInfoMessage('')
              }}
            >
              ログイン画面に戻る
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-link btn-sm text-decoration-none"
              onClick={() => {
                setAuthMode(authMode === 'register' ? 'login' : 'register')
                setError('')
                setInfoMessage('')
              }}
            >
              {authMode === 'register'
                ? 'すでにアカウントをお持ちの方はこちら（ログイン）'
                : 'アカウントをお持ちでない方はこちら（新規登録）'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}