import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthShell, { PasswordRules, passwordOk } from '../components/AuthShell'
import { changeMyPassword, signOut } from '../services/api'

// First sign-in with a temporary password: the rest of DocuChain opens after this
export default function ChangePassword() {
  const user = JSON.parse(localStorage.getItem('user') || '{}')
  const [form, setForm] = useState({ current: '', pw: '', confirm: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (form.pw !== form.confirm) { setError('The two new passwords do not match.'); return }
    setLoading(true)
    try {
      await changeMyPassword(form.current, form.pw)
      localStorage.setItem('user', JSON.stringify({ ...user, mustChangePassword: false }))
      navigate('/')
    } catch (err) {
      setError(err.response?.data?.error || 'The password could not be changed.')
    } finally {
      setLoading(false)
    }
  }

  async function cancel() {
    await signOut()
    navigate('/login')
  }

  return (
    <AuthShell back={false}>
      <h2 style={{ fontSize: '17px', fontWeight: 600, margin: '0 0 0.5rem', color: 'var(--text)' }}>Choose your own password</h2>
      <p style={{ fontSize: '13px', color: 'var(--text2)', margin: '0 0 1.25rem', lineHeight: 1.6 }}>
        Hello <strong>{user.username}</strong>. You signed in with a temporary password. Choose your own password to continue. The temporary password stops working after this.
      </p>
      <form onSubmit={submit}>
        {error && <div className="login-error">{error}</div>}
        <label className="auth-label">TEMPORARY PASSWORD (FROM THE EMAIL)</label>
        <input type="password" value={form.current} onChange={e => setForm(f => ({ ...f, current: e.target.value }))} required autoFocus style={{ marginBottom: '1rem' }} />
        <label className="auth-label">NEW PASSWORD</label>
        <input type="password" value={form.pw} onChange={e => setForm(f => ({ ...f, pw: e.target.value }))} required style={{ marginBottom: '8px' }} />
        <PasswordRules password={form.pw} username={user.username} />
        <label className="auth-label">TYPE IT AGAIN</label>
        <input type="password" value={form.confirm} onChange={e => setForm(f => ({ ...f, confirm: e.target.value }))} required style={{ marginBottom: '1.25rem' }} />
        <button type="submit" className="btn-primary" style={{ width: '100%', padding: '11px' }} disabled={loading || !passwordOk(form.pw, user.username)}>
          {loading ? 'Saving...' : 'Save and continue →'}
        </button>
        <button type="button" className="link-button" style={{ marginTop: '1rem' }} onClick={cancel}>Sign out</button>
      </form>
    </AuthShell>
  )
}
