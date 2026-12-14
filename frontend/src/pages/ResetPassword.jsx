import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthShell, { PasswordRules, passwordOk } from '../components/AuthShell'
import { checkResetToken, resetPassword } from '../services/api'

// Opened from the link in the "Reset your password" email
export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [username, setUsername] = useState(null)
  const [form, setForm] = useState({ pw: '', confirm: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) { setError('This link is not complete. Open it again from the email.'); setLoading(false); return }
    checkResetToken(token)
      .then(res => setUsername(res.data.username))
      .catch(err => setError(err.response?.data?.error || 'This link could not be checked.'))
      .finally(() => setLoading(false))
  }, [token])

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (form.pw !== form.confirm) { setError('The two passwords do not match.'); return }
    setLoading(true)
    try {
      const res = await resetPassword(token, form.pw)
      setDone(res.data.message)
    } catch (err) {
      setError(err.response?.data?.error || 'The password could not be changed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell>
      <h2 style={{ fontSize: '17px', fontWeight: 600, margin: '0 0 1rem', color: 'var(--text)' }}>Choose a new password</h2>
      {done ? (
        <>
          <div className="login-info">✓ {done}</div>
          <Link to="/login" className="btn-primary" style={{ display: 'block', textAlign: 'center', padding: '11px' }}>Sign in</Link>
        </>
      ) : loading && !username ? (
        <p style={{ color: 'var(--text2)' }}>Checking your link...</p>
      ) : !username ? (
        <>
          <div className="login-error">{error}</div>
          <Link to="/forgot-password" className="btn-primary" style={{ display: 'block', textAlign: 'center', padding: '11px' }}>Ask for a new link</Link>
        </>
      ) : (
        <form onSubmit={submit}>
          <p style={{ fontSize: '13px', color: 'var(--text2)', margin: '0 0 1rem' }}>Account: <strong>{username}</strong></p>
          {error && <div className="login-error">{error}</div>}
          <label className="auth-label">NEW PASSWORD</label>
          <input type="password" value={form.pw} onChange={e => setForm(f => ({ ...f, pw: e.target.value }))} required autoFocus style={{ marginBottom: '8px' }} />
          <PasswordRules password={form.pw} username={username} />
          <label className="auth-label">TYPE IT AGAIN</label>
          <input type="password" value={form.confirm} onChange={e => setForm(f => ({ ...f, confirm: e.target.value }))} required style={{ marginBottom: '1.25rem' }} />
          <button type="submit" className="btn-primary" style={{ width: '100%', padding: '11px' }} disabled={loading || !passwordOk(form.pw, username)}>
            {loading ? 'Saving...' : 'Save new password'}
          </button>
        </form>
      )}
    </AuthShell>
  )
}
