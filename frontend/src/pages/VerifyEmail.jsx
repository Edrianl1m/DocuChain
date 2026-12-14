import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { verifyEmailLink } from '../services/api'

// Opened from the button in the verification email (no sign-in needed)
export default function VerifyEmail() {
  const [params] = useSearchParams()
  const [state, setState] = useState({ loading: true, ok: false, message: '' })
  const done = useRef(false)

  useEffect(() => {
    if (done.current) return
    done.current = true
    const token = params.get('token')
    if (!token) { setState({ loading: false, ok: false, message: 'This link is not complete. Open it again from the email.' }); return }
    verifyEmailLink(token)
      .then(res => setState({ loading: false, ok: true, message: res.data.message, username: res.data.username }))
      .catch(err => setState({ loading: false, ok: false, message: err.response?.data?.error || 'The link could not be checked.' }))
  }, [])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem' }}>
      <div className="card animate-in" style={{ maxWidth: '420px', width: '100%', padding: '2rem', textAlign: 'center' }}>
        <img src="/logo.png" alt="DocuChain" style={{ width: '120px', height: 'auto', margin: '0 auto 1.25rem', display: 'block' }} />
        {state.loading ? (
          <p style={{ color: 'var(--text2)' }}>Checking your link...</p>
        ) : (
          <>
            <div style={{ fontSize: '40px', marginBottom: '0.5rem' }}>{state.ok ? '✅' : '⚠️'}</div>
            <h1 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--text)' }}>
              {state.ok ? 'Email confirmed' : 'Link did not work'}
            </h1>
            <p style={{ color: 'var(--text2)', fontSize: '14px', lineHeight: 1.6, marginBottom: '1.5rem' }}>
              {state.message}{state.ok && state.username ? ` (account: ${state.username})` : ''}
            </p>
            <Link to="/login" className="btn-primary" style={{ display: 'inline-block', padding: '10px 20px' }}>Go to sign in</Link>
          </>
        )}
      </div>
    </div>
  )
}
