import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { getCurrentUser } from 'aws-amplify/auth'
import { Hub } from 'aws-amplify/utils'

export default function ProtectedRoute({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let isMounted = true

    // 現在の認証状態をチェックする関数
    const checkUser = async () => {
      try {
        const currentUser = await getCurrentUser()
        if (isMounted) setUser(currentUser)
      } catch {
        // 未ログインの場合はエラーがスローされるため null をセット
        if (isMounted) setUser(null)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    checkUser()

    // AWS Amplify Hub で認証イベント（ログイン・ログアウト）の変化を監視
    const unsubscribe = Hub.listen('auth', ({ payload }) => {
      if (payload.event === 'signedIn') {
        checkUser()
      } else if (payload.event === 'signedOut') {
        if (isMounted) setUser(null)
      }
    })

    // コンポーネント破棄時に監視解除
    return () => {
      isMounted = false
      unsubscribe()
    }
  }, [])

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">読み込み中...</span>
        </div>
      </div>
    )
  }

  // 未ログインの場合はログイン画面へ転送
  if (!user) {
    return <Navigate to="/login" replace />
  }

  return children
}