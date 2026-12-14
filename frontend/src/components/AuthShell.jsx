import { Link } from 'react-router-dom'

// Same frame as the sign-in page (logo, grid background, footer links)
export default function AuthShell({ children, back = true }) {
  return (
    <div className="auth-page">
      <div style={{
        position: 'fixed', inset: 0, zIndex: 0,
        backgroundImage: 'linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)',
        backgroundSize: '40px 40px', opacity: 0.3,
      }} />
      <div className="auth-card animate-in">
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <img src="/logo.png" alt="DocuChain" style={{ width: '130px', height: 'auto', display: 'block', margin: '0 auto 0.5rem' }} />
          <p style={{ color: 'var(--text2)', fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace' }}>Blockchain Document Management</p>
        </div>
        <div className="card" style={{ padding: '2rem' }}>{children}</div>
        {back && (
          <p style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '13px' }}>
            <Link to="/login" style={{ color: 'var(--accent)' }}>← Back to sign in</Link>
          </p>
        )}
      </div>
    </div>
  )
}

// Password rules, ticked as the person types (same rules as the server)
export function PasswordRules({ password, username }) {
  const rules = [
    { ok: password.length >= 8, text: 'At least 8 characters' },
    { ok: /[A-Za-z]/.test(password) && /\d/.test(password), text: 'Letters and numbers' },
    { ok: !username || !password.toLowerCase().includes(String(username).toLowerCase()), text: 'Does not contain your username' },
  ]
  return (
    <div className="pw-rules">
      {rules.map(r => <div key={r.text} className={r.ok && password ? 'ok' : ''}>{r.ok && password ? '✓' : '○'} {r.text}</div>)}
    </div>
  )
}

export const passwordOk = (password, username) =>
  password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password) &&
  (!username || !password.toLowerCase().includes(String(username).toLowerCase()))
