import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { login, verifyEmailCode, resendVerification } from '../services/api'

const labelStyle = { display: 'block', fontSize: '12px', color: 'var(--text2)', marginBottom: '6px', fontFamily: 'IBM Plex Mono, monospace' }

export default function Login() {
  const [form, setForm] = useState({ username: '', password: '' })
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  // Set when the password was right but the email is not confirmed yet
  const [pending, setPending] = useState(null)
  const [code, setCode] = useState('')
  const navigate = useNavigate()

  function signedIn(data) {
    localStorage.setItem('token', data.token)
    localStorage.setItem('user', JSON.stringify(data.user))
    // Temporary password from the administrator: choose your own first
    navigate(data.user.mustChangePassword ? '/change-password' : '/')
  }

  async function handleVerify(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    setLoading(true)
    try {
      const res = await verifyEmailCode(pending.pendingToken, code)
      signedIn(res.data)
    } catch (err) {
      setError(err.response?.data?.error || 'The code could not be checked. Try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleResend() {
    setError('')
    setInfo('')
    try {
      const res = await resendVerification(pending.pendingToken)
      if (res.data.alreadyVerified) { setPending(null); setInfo(res.data.message); return }
      setInfo(res.data.message)
    } catch (err) {
      setError(err.response?.data?.error || 'A new code could not be sent.')
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    setLoading(true)
    try {
      const res = await login(form.username, form.password)
      signedIn(res.data)
    } catch (err) {
      const status = err.response?.status
      const data = err.response?.data || {}
      if (status === 403 && data.code === 'EMAIL_NOT_VERIFIED') {
        setPending(data)
        setCode('')
        setInfo(data.codeWaiting
          ? `We sent a 6-digit code to ${data.maskedEmail}. Type it below to finish signing in.`
          : `Your email ${data.maskedEmail} is not confirmed yet. Click "Send a new code" to get one.`)
      }
      else if (status === 401) setError('Incorrect username or password.')
      else if (status === 429) setError('Too many login attempts. Please wait a few minutes and try again.')
      else if (!err.response) setError('Cannot reach the server. Check your connection and try again.')
      else setError(err.response?.data?.error || 'Login failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--bg)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '2rem',
    }}>
      {/* Background grid */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 0,
        backgroundImage: 'linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)',
        backgroundSize: '40px 40px', opacity: 0.3,
      }} />

      <div className="animate-in" style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: '380px' }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <h1 style={{ margin: '0 0 0.75rem' }}>
            <img src="/logo.png" alt="DocuChain" style={{ width: '150px', height: 'auto', display: 'block', margin: '0 auto' }} />
          </h1>
          <p style={{ color: 'var(--text2)', fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace' }}>Blockchain Document Management</p>
        </div>

        {/* Form */}
        <div className="card" style={{ padding: '2rem' }}>
          {pending ? (
            <form onSubmit={handleVerify}>
              <h2 style={{ fontSize: '16px', fontWeight: 600, margin: '0 0 0.5rem', color: 'var(--text)' }}>Confirm your email</h2>
              {info && <div className="login-info">{info}</div>}
              {error && <div className="login-error">{error}</div>}
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={labelStyle}>6-DIGIT CODE</label>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  maxLength={6}
                  value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
                  style={{ fontSize: '22px', letterSpacing: '0.4em', textAlign: 'center', fontFamily: 'IBM Plex Mono, monospace' }}
                  autoFocus
                  required
                />
              </div>
              <button type="submit" className="btn-primary" style={{ width: '100%', padding: '11px' }} disabled={loading || code.length !== 6}>
                {loading ? 'Checking...' : 'Confirm and sign in →'}
              </button>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem', fontSize: '13px' }}>
                <button type="button" className="link-button" onClick={handleResend}>Send a new code</button>
                <button type="button" className="link-button" onClick={() => { setPending(null); setError(''); setInfo('') }}>Back</button>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text3)', marginTop: '1rem', lineHeight: 1.5 }}>
                Can't find it? Check the spam folder. You can also click the button in the email.
              </p>
            </form>
          ) : (
          <form onSubmit={handleSubmit}>
            {info && <div className="login-info">{info}</div>}
            {error && (
              <div style={{
                background: 'var(--red-bg)', border: '1px solid var(--status-tampered-border)',
                color: 'var(--red)', padding: '10px 14px', borderRadius: 'var(--radius)',
                fontSize: '13px', marginBottom: '1.25rem',
              }}>{error}</div>
            )}

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text2)', marginBottom: '6px', fontFamily: 'IBM Plex Mono, monospace' }}>USERNAME</label>
              <input
                type="text"
                placeholder="Enter username"
                value={form.username}
                onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
                required
              />
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text2)', marginBottom: '6px', fontFamily: 'IBM Plex Mono, monospace' }}>PASSWORD</label>
              <input
                type="password"
                placeholder="Enter password"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                required
              />
            </div>

            <button type="submit" className="btn-primary" style={{ width: '100%', padding: '11px' }} disabled={loading}>
              {loading ? 'Signing in...' : 'Sign in →'}
            </button>
            <p style={{ textAlign: 'center', marginTop: '1rem', fontSize: '13px' }}>
              <Link to="/forgot-password" style={{ color: 'var(--accent)' }}>Forgot password?</Link>
            </p>
          </form>
          )}

        </div>

        <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '13px' }}>
          <Link to="/" style={{ color: 'var(--accent)' }}>← Back to public resolutions</Link>
        </p>
        <p style={{ textAlign: 'center', marginTop: '0.5rem', fontSize: '12px', color: 'var(--text3)' }}>
          DocuChain · DNSC Institute of Computing
        </p>
      </div>
    </div>
  )
}
