import { useState } from 'react'
import AuthShell from '../components/AuthShell'
import { forgotPassword } from '../services/api'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await forgotPassword(email)
      setSent(res.data.message)
    } catch (err) {
      setError(err.response?.data?.error || 'The request could not be sent. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell>
      <h2 style={{ fontSize: '17px', fontWeight: 600, margin: '0 0 0.5rem', color: 'var(--text)' }}>Forgot your password?</h2>
      {sent ? (
        <>
          <div className="login-info">{sent}</div>
          <p style={{ fontSize: '13px', color: 'var(--text2)', lineHeight: 1.6 }}>
            Open the email and click <strong>Choose a new password</strong>. The link works once and expires in 30 minutes.
          </p>
        </>
      ) : (
        <form onSubmit={submit}>
          <p style={{ fontSize: '13px', color: 'var(--text2)', margin: '0 0 1.25rem', lineHeight: 1.6 }}>
            Type the email address of your DocuChain account. We will send you a link to choose a new password.
          </p>
          {error && <div className="login-error">{error}</div>}
          <label className="auth-label">EMAIL ADDRESS</label>
          <input type="email" placeholder="name@dnsc.edu.ph" value={email} onChange={e => setEmail(e.target.value)} required autoFocus style={{ marginBottom: '1.25rem' }} />
          <button type="submit" className="btn-primary" style={{ width: '100%', padding: '11px' }} disabled={loading}>
            {loading ? 'Sending...' : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthShell>
  )
}
