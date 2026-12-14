import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { changeMyPassword, getMe, getUnreadCount, changeMyEmail, sendMyEmailCode, confirmMyEmail, signOut } from '../../services/api'
import { startLive, onLive } from '../../services/liveNotifications'
import { P, can, roleInfo } from '../../constants/roles'
import { LayoutDashboard, Bell, Archive, Upload, ShieldCheck, Search, ScrollText, BarChart3, Blocks, Globe, Users } from 'lucide-react'

const NAV = [
  // One line-icon set (lucide) so every item has the same size, weight and colour
  // Plain-language labels; `hint` is the tooltip
  { to: '/',           icon: LayoutDashboard, label: 'Home',               hint: 'Your overview and what you can do' },
  { to: '/notifications', icon: Bell,         label: 'Notifications',      hint: 'New documents, alerts and changes that concern you', badge: true },
  { to: '/repository', icon: Archive,         label: 'Records',            hint: 'Documents filed by year and quarter' },
  { to: '/upload',     icon: Upload,          label: 'Add a Document',     hint: 'Save a new document', perm: P.UPLOAD },
  { to: '/verify',     icon: ShieldCheck,     label: 'Check a Document',   hint: 'Find out if a copy is genuine or was changed' },
  { to: '/search',     icon: Search,          label: 'Search',             hint: 'Find a document by word, number or title' },
  { to: '/audit',      icon: ScrollText,      label: 'Activity Log',       hint: 'Who added, opened or checked documents', perm: P.AUDIT },
  { to: '/analytics',  icon: BarChart3,       label: 'Reports',            hint: 'Charts of document use', perm: P.ANALYTICS },
  { to: '/explorer',   icon: Blocks,          label: 'Blockchain Records', hint: 'The permanent records behind every document (technical)', perm: P.AUDIT },
  { to: '/publishing', icon: Globe,           label: 'Public Website',     hint: 'Resolutions shown to the public', perm: [P.PUBLISH, P.UPLOAD] },
  { to: '/users',      icon: Users,           label: 'User Accounts',      hint: 'Accounts and roles', perm: P.USERS },
]

export default function Sidebar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const user = JSON.parse(localStorage.getItem('user') || '{}')
  const role = roleInfo(user.role)

  const [me, setMe] = useState(null)

  // Keep the menus in step with the role on the server (it can be changed by the administrator)
  useEffect(() => {
    getMe().then(res => {
      const fresh = res.data.user
      setMe(fresh)
      if (fresh && fresh.role !== user.role) {
        localStorage.setItem('user', JSON.stringify({ ...user, role: fresh.role }))
        window.location.reload()
      }
    }).catch(() => {})
  }, [])

  // Unread notifications: pushed live by the server (no refresh); a pop-up for each new one
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    getUnreadCount().then(r => setUnread(r.data.unread)).catch(() => {})
    const stop = startLive()
    const offUnread = onLive('unread', d => setUnread(d.unread))
    const offNew = onLive('notification', n => {
      // Role changed by the administrator: switch the menu to the new role
      if (n.type === 'account') {
        getMe().then(res => {
          const fresh = res.data.user
          const saved = JSON.parse(localStorage.getItem('user') || '{}')
          if (fresh && fresh.role !== saved.role) {
            localStorage.setItem('user', JSON.stringify({ ...saved, role: fresh.role }))
            setTimeout(() => window.location.reload(), 2500)
          }
        }).catch(() => {})
      }
      const show = n.level === 'danger' ? toast.error : toast
      show(n.title, { duration: 6000, icon: n.level === 'danger' ? undefined : '🔔', id: n.id })
    })
    return () => { stop(); offUnread(); offNew() }
  }, [])

  // My email: add / change it and confirm it with the 6-digit code
  const [showEmail, setShowEmail] = useState(false)
  const [emailForm, setEmailForm] = useState({ email: '', password: '', code: '' })
  const [emailMsg, setEmailMsg] = useState({ type: '', text: '' })
  const [emailBusy, setEmailBusy] = useState(false)
  const emailWaiting = me?.email && !me.emailVerified

  async function emailAction(fn) {
    setEmailBusy(true)
    setEmailMsg({ type: '', text: '' })
    try {
      const res = await fn()
      if (res.data.user) setMe(m => ({ ...m, ...res.data.user }))
      setEmailMsg({ type: res.data.emailSent === false ? 'warning' : 'success', text: res.data.message })
      return res
    } catch (err) {
      setEmailMsg({ type: 'error', text: err.response?.data?.error || 'Something went wrong. Try again.' })
    } finally {
      setEmailBusy(false)
    }
  }

  async function saveEmail(e) {
    e.preventDefault()
    const res = await emailAction(() => changeMyEmail(emailForm.email, emailForm.password))
    if (res) setEmailForm(f => ({ ...f, password: '', code: '' }))
  }

  async function confirmCode(e) {
    e.preventDefault()
    const res = await emailAction(() => confirmMyEmail(emailForm.code))
    if (res) {
      setEmailForm({ email: '', password: '', code: '' })
      setTimeout(() => { setShowEmail(false); setEmailMsg({ type: '', text: '' }) }, 2500)
    }
  }

  const [showPw, setShowPw] = useState(false)
  const [pwForm, setPwForm] = useState({ current: '', newPw: '', confirm: '' })
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')
  const [pwLoading, setPwLoading] = useState(false)

  async function logout() {
    await signOut()
    navigate('/login')
  }

  async function handleChangePw(e) {
    e.preventDefault()
    setPwError('')
    setPwSuccess('')
    if (pwForm.newPw !== pwForm.confirm) {
      setPwError('New passwords do not match.')
      return
    }
    if (pwForm.newPw.length < 8 || !/[A-Za-z]/.test(pwForm.newPw) || !/\d/.test(pwForm.newPw)) {
      setPwError('Use at least 8 characters with letters and numbers.')
      return
    }
    setPwLoading(true)
    try {
      await changeMyPassword(pwForm.current, pwForm.newPw)
      setPwSuccess('Password changed!')
      setPwForm({ current: '', newPw: '', confirm: '' })
      setTimeout(() => { setShowPw(false); setPwSuccess('') }, 2000)
    } catch (err) {
      setPwError(err.response?.data?.error || 'Failed to change password.')
    } finally {
      setPwLoading(false)
    }
  }

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sidebar-brand">
        <img src="/logo-mark.png" alt="DocuChain logo" style={{ width: '36px', height: '36px', objectFit: 'contain', flexShrink: 0 }} />
        <div className="sidebar-brand-copy">
            <div className="sidebar-brand-name">DNSC</div>
            <div className="sidebar-brand-subtitle">DocuChain System</div>
          </div>
      </div>

      {/* Nav */}
      <nav className="sidebar-nav">
        {/* Menu items follow the role's permissions (ToR-based roles) */}
        {NAV.filter(n => !n.perm || [].concat(n.perm).some(p => can(user, p))).map(n => {
          const active = n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)
          return (
            <Link key={n.to} to={n.to} title={n.hint} className={`sidebar-link${active ? ' is-active' : ''}`}>
              <span className="sidebar-icon"><n.icon size={18} strokeWidth={2} aria-hidden="true" /></span>
              <span className="sidebar-link-label">{n.label}</span>
              {n.badge && unread > 0 && <span className="sidebar-badge" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}
            </Link>
          )
        })}
      </nav>

      {/* User info */}
      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div className="sidebar-avatar">
            {(user.username || 'U')[0].toUpperCase()}
          </div>
          <div style={{ overflow: 'hidden', flex: 1 }}>
            <div className="sidebar-username">{user.username}</div>
            <div className="sidebar-role" title={`${role.office} · ${role.tor}`}>{role.label}</div>
          </div>
        </div>

        {/* Email status */}
        {me && (
          <div className={`sidebar-email${me.emailVerified ? '' : ' is-warning'}`} title={me.email || ''}>
            {me.emailVerified ? `✓ ${me.email}` : me.email ? '⚠ Email not confirmed yet' : '⚠ No email added yet'}
          </div>
        )}

        <button
          onClick={() => { setShowEmail(!showEmail); setEmailMsg({ type: '', text: '' }); setShowPw(false) }}
          className="sidebar-action"
        >
          {me?.emailVerified ? 'Change Email' : me?.email ? 'Confirm Email' : 'Add Email'}
        </button>

        {showEmail && (
          <div style={{ marginBottom: '8px' }}>
            {emailMsg.text && (
              <div style={{ fontSize: '11px', marginBottom: '6px', padding: '6px 8px', borderRadius: '4px', lineHeight: 1.4,
                color: emailMsg.type === 'error' ? 'var(--red)' : emailMsg.type === 'warning' ? 'var(--yellow)' : 'var(--green)',
                background: emailMsg.type === 'error' ? 'var(--red-bg)' : emailMsg.type === 'warning' ? 'var(--yellow-bg)' : 'var(--green-bg)' }}>
                {emailMsg.text}
              </div>
            )}
            {emailWaiting && (
              <form onSubmit={confirmCode} style={{ marginBottom: '8px' }}>
                <div style={{ fontSize: '11px', color: '#dceee5', marginBottom: '6px', lineHeight: 1.4 }}>Type the 6-digit code sent to {me.email}.</div>
                <input
                  inputMode="numeric" placeholder="6-digit code" maxLength={6}
                  value={emailForm.code}
                  onChange={e => setEmailForm(f => ({ ...f, code: e.target.value.replace(/\D/g, '') }))}
                  style={{ marginBottom: '6px', fontSize: '13px', padding: '7px 10px', letterSpacing: '0.3em', textAlign: 'center' }}
                  required
                />
                <button type="submit" className="btn-primary" style={{ width: '100%', padding: '7px', fontSize: '12px', marginBottom: '6px' }} disabled={emailBusy || emailForm.code.length !== 6}>
                  Confirm email
                </button>
                <button type="button" className="sidebar-action" onClick={() => emailAction(sendMyEmailCode)} disabled={emailBusy}>
                  Send a new code
                </button>
              </form>
            )}
            <form onSubmit={saveEmail}>
              <input
                type="email" placeholder={me?.email ? 'New email address' : 'Your email address'}
                value={emailForm.email}
                onChange={e => setEmailForm(f => ({ ...f, email: e.target.value }))}
                style={{ marginBottom: '6px', fontSize: '12px', padding: '7px 10px' }}
                required
              />
              <input
                type="password" placeholder="Current password"
                value={emailForm.password}
                onChange={e => setEmailForm(f => ({ ...f, password: e.target.value }))}
                style={{ marginBottom: '8px', fontSize: '12px', padding: '7px 10px' }}
                required
              />
              <button type="submit" className="btn-primary" style={{ width: '100%', padding: '7px', fontSize: '12px' }} disabled={emailBusy}>
                {emailBusy ? 'Please wait...' : 'Send confirmation code'}
              </button>
            </form>
          </div>
        )}

        {/* Change password toggle */}
        <button
          onClick={() => { setShowPw(!showPw); setPwError(''); setPwSuccess(''); setShowEmail(false) }}
          className="sidebar-action"
        >
          Change Password
        </button>

        {/* Change password form */}
        {showPw && (
          <form onSubmit={handleChangePw} style={{ marginBottom: '8px' }}>
            {pwError && <div style={{ fontSize: '11px', color: 'var(--red)', marginBottom: '6px', background: 'var(--red-bg)', padding: '6px 8px', borderRadius: '4px' }}>{pwError}</div>}
            {pwSuccess && <div style={{ fontSize: '11px', color: 'var(--green)', marginBottom: '6px', background: 'var(--green-bg)', padding: '6px 8px', borderRadius: '4px' }}>{pwSuccess}</div>}
            <input
              type="password" placeholder="Current password"
              value={pwForm.current}
              onChange={e => setPwForm(f => ({ ...f, current: e.target.value }))}
              style={{ marginBottom: '6px', fontSize: '12px', padding: '7px 10px' }}
              required
            />
            <input
              type="password" placeholder="New password"
              value={pwForm.newPw}
              onChange={e => setPwForm(f => ({ ...f, newPw: e.target.value }))}
              style={{ marginBottom: '6px', fontSize: '12px', padding: '7px 10px' }}
              required
            />
            <input
              type="password" placeholder="Confirm new password"
              value={pwForm.confirm}
              onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))}
              style={{ marginBottom: '8px', fontSize: '12px', padding: '7px 10px' }}
              required
            />
            <button type="submit" className="btn-primary" style={{ width: '100%', padding: '7px', fontSize: '12px' }} disabled={pwLoading}>
              {pwLoading ? 'Saving...' : 'Update Password'}
            </button>
          </form>
        )}

        {/* Sign out */}
        <button onClick={logout} className="sidebar-action">
          Sign out
        </button>
      </div>
    </aside>
  )
}
