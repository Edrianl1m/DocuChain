import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import api, { setUserEmail, sendUserCode, resetUserPassword } from '../services/api'
import { PageHeader, Alert, Spinner, EmptyState } from '../components/ui/Components'
import { ROLES, ROLE_KEYS, DEFAULT_ROLE, roleInfo, normalizeRole } from '../constants/roles'

export default function UserManagement() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ username: '', email: '', role: DEFAULT_ROLE })
  const [emailEnabled, setEmailEnabled] = useState(true)
  const [editEmail, setEditEmail] = useState({ id: null, email: '' })
  const [submitting, setSubmitting] = useState(false)

  const currentUser = JSON.parse(localStorage.getItem('user') || '{}')
  const navigate = useNavigate()

  // Redirect non-admins
  useEffect(() => {
    if (currentUser.role !== 'admin') navigate('/')
  }, [])

  useEffect(() => {
    loadUsers()
  }, [])

  async function loadUsers() {
    try {
      const res = await api.get('/users')
      setUsers(res.data.users)
      setEmailEnabled(res.data.emailEnabled !== false)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load users.')
    } finally {
      setLoading(false)
    }
  }

  async function handleCreate(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await api.post('/users', form)
      setSuccess(res.data.message)
      setForm({ username: '', email: '', role: DEFAULT_ROLE })
      setShowForm(false)
      loadUsers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create user.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRoleChange(user, role) {
    if (role === normalizeRole(user.role)) return
    if (!window.confirm(`Change ${user.username} from ${roleInfo(user.role).label} to ${ROLES[role].label}?`)) return
    setError('')
    setSuccess('')
    try {
      const res = await api.patch(`/users/${user.id}/role`, { role })
      setSuccess(res.data.message)
      loadUsers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to change the role.')
    }
  }

  // Only one active account may hold a unique role (College President)
  const uniqueTaken = key => ROLES[key].unique && users.some(u => u.isActive && normalizeRole(u.role) === key)

  async function handleToggle(user) {
    setError('')
    try {
      const res = await api.patch(`/users/${user.id}/toggle`)
      setSuccess(`User "${user.username}" ${res.data.isActive ? 'activated' : 'deactivated'}.`)
      loadUsers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update user.')
    }
  }

  async function handleResetPassword(user) {
    if (!window.confirm(`Send ${user.username} a new temporary password by email? Their current password stops working and they must choose a new one at the next sign-in.`)) return
    setError('')
    setSuccess('')
    try {
      const res = await resetUserPassword(user.id)
      setSuccess(res.data.message)
      loadUsers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to reset the password.')
    }
  }

  async function handleSaveEmail(user) {
    setError('')
    setSuccess('')
    try {
      const res = await setUserEmail(user.id, editEmail.email)
      setSuccess(res.data.message)
      setEditEmail({ id: null, email: '' })
      loadUsers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to change the email.')
    }
  }

  async function handleSendCode(user) {
    setError('')
    setSuccess('')
    try {
      const res = await sendUserCode(user.id)
      setSuccess(res.data.message)
      loadUsers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to send the code.')
    }
  }

  async function handleDelete(user) {
    if (!window.confirm(`Delete user "${user.username}"? This cannot be undone.`)) return
    setError('')
    try {
      await api.delete(`/users/${user.id}`)
      setSuccess(`User "${user.username}" deleted.`)
      loadUsers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete user.')
    }
  }

  if (loading) return <Spinner />

  return (
    <div className="animate-in">
      <PageHeader
        title="User Accounts"
        sub="Accounts and roles. Roles follow the DNSC Organizational Structure and Terms of Reference (2025)."
        action={
          <button className="btn-primary" onClick={() => { setShowForm(!showForm); setError(''); setSuccess('') }}>
            {showForm ? 'Cancel' : '+ Add User'}
          </button>
        }
      />

      {error && <Alert type="error">{error}</Alert>}
      {success && <Alert type="success">{success}</Alert>}
      {!emailEnabled && (
        <Alert type="warning">
          Email sending is not set up on this server yet, so verification codes were not emailed. The code is shown here after you add a user or click "Send code", so you can give it to the person.
        </Alert>
      )}

      {/* Create user form */}
      {showForm && (
        <div className="card animate-in" style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '14px', fontWeight: '500', marginBottom: '1.25rem', color: 'var(--text2)', fontFamily: 'IBM Plex Mono, monospace', textTransform: 'uppercase' }}>New User</h2>
          <form onSubmit={handleCreate}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', marginBottom: '6px' }}>USERNAME</label>
                <input
                  placeholder="e.g. jdoe"
                  value={form.username}
                  onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', marginBottom: '6px' }}>EMAIL</label>
                <input
                  type="email"
                  placeholder="e.g. jdoe@dnsc.edu.ph"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', marginBottom: '6px' }}>ROLE</label>
                <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
                  {ROLE_KEYS.map(key => (
                    <option key={key} value={key} disabled={uniqueTaken(key)}>
                      {ROLES[key].label}{uniqueTaken(key) ? ' (already assigned)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text2)', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: '6px', padding: '10px 12px', marginBottom: '1rem', lineHeight: 1.5 }}>
              <strong>{ROLES[form.role].label}</strong> · {ROLES[form.role].office} · {ROLES[form.role].tor}
              <div style={{ color: 'var(--text3)' }}>{ROLES[form.role].duties}</div>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text3)', margin: '0 0 1rem' }}>
              DocuChain makes a secure temporary password and emails it with a 6-digit verification code. The person confirms the email, signs in, and must choose their own password before using DocuChain. The temporary password expires after 72 hours.
            </p>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create User'}
            </button>
          </form>
        </div>
      )}

      {/* Users table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {users.length === 0 ? (
          <EmptyState icon="👤" message="No users found" />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {['Username', 'Email', 'Role', 'Created', 'Status', 'Actions'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '12px 16px', fontSize: '11px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', fontWeight: '400' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map(user => (
                <tr key={user.id}
                  style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.1s' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg3)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  {/* Username */}
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{
                        width: '30px', height: '30px', borderRadius: '50%',
                        background: normalizeRole(user.role) === 'admin' ? 'var(--accent2)' : 'var(--bg4)',
                        border: '1px solid var(--border2)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '12px', fontWeight: '600', color: 'var(--accent)',
                        flexShrink: 0,
                      }}>
                        {user.username[0].toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: '500', fontSize: '13px', color: 'var(--text)' }}>
                          {user.username}
                          {user.username === currentUser.username && (
                            <span style={{ fontSize: '10px', color: 'var(--text3)', marginLeft: '6px' }}>(you)</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Email + verification */}
                  <td style={{ padding: '12px 16px', fontSize: '12px', minWidth: '200px' }}>
                    {editEmail.id === user.id ? (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          type="email" placeholder="name@dnsc.edu.ph"
                          value={editEmail.email}
                          onChange={e => setEditEmail(x => ({ ...x, email: e.target.value }))}
                          style={{ width: '170px', padding: '4px 8px', fontSize: '12px' }}
                        />
                        <button onClick={() => handleSaveEmail(user)} className="btn-primary" style={{ padding: '4px 10px', fontSize: '11px' }}>Save</button>
                        <button onClick={() => setEditEmail({ id: null, email: '' })} className="btn-ghost" style={{ padding: '4px 10px', fontSize: '11px' }}>✕</button>
                      </div>
                    ) : (
                      <>
                        <div style={{ color: user.email ? 'var(--text)' : 'var(--text3)', wordBreak: 'break-all' }}>{user.email || 'No email'}</div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '3px', flexWrap: 'wrap' }}>
                          {user.email && (user.emailVerified
                            ? <span className="email-status" style={{ color: 'var(--green)' }}>✓ Confirmed</span>
                            : <span className="email-status" style={{ color: 'var(--yellow)' }}>● Waiting for confirmation</span>)}
                          {user.email && !user.emailVerified && (
                            <button className="link-button" style={{ fontSize: '11px' }} onClick={() => handleSendCode(user)}>Send code</button>
                          )}
                          <button className="link-button" style={{ fontSize: '11px' }} onClick={() => setEditEmail({ id: user.id, email: user.email || '' })}>
                            {user.email ? 'Change' : 'Add email'}
                          </button>
                        </div>
                      </>
                    )}
                  </td>

                  {/* Role */}
                  <td style={{ padding: '12px 16px' }}>
                    {user.username === currentUser.username ? (
                      <span className={`badge ${roleInfo(user.role).badge}`} title={roleInfo(user.role).office}>{roleInfo(user.role).label}</span>
                    ) : (
                      <select
                        value={normalizeRole(user.role)}
                        onChange={e => handleRoleChange(user, e.target.value)}
                        title={`${roleInfo(user.role).office} · ${roleInfo(user.role).tor}`}
                        style={{ padding: '4px 8px', fontSize: '12px', width: 'auto', minWidth: '190px' }}
                      >
                        {ROLE_KEYS.map(key => (
                          <option key={key} value={key} disabled={key !== normalizeRole(user.role) && user.isActive && uniqueTaken(key)}>
                            {ROLES[key].label}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>

                  {/* Created */}
                  <td style={{ padding: '12px 16px', fontSize: '11px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace' }}>
                    {user.createdAt?.slice(0, 10)}
                  </td>

                  {/* Status */}
                  <td style={{ padding: '12px 16px' }}>
                    {user.isActive
                      ? <span className="badge badge-green">● Active</span>
                      : <span className="badge badge-red">● Inactive</span>
                    }
                    {user.mustChangePassword && (
                      <div style={{ fontSize: '11px', color: 'var(--yellow)', marginTop: '4px' }} title={user.tempPasswordExpires ? `Temporary password expires ${new Date(user.tempPasswordExpires).toLocaleString()}` : ''}>
                        Temporary password{user.tempPasswordExpires && new Date(user.tempPasswordExpires) < new Date() ? ' (expired)' : ''}
                      </div>
                    )}
                    <div style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '4px' }}>
                      {user.lastLoginAt ? `Last sign-in ${new Date(user.lastLoginAt).toLocaleDateString()}` : 'Never signed in'}
                    </div>
                  </td>

                  {/* Actions */}
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>

                      {/* Toggle active */}
                      {user.username !== currentUser.username && (
                        <button
                          onClick={() => handleToggle(user)}
                          style={{
                            background: user.isActive ? 'var(--yellow-bg)' : 'var(--green-bg)',
                            border: `1px solid ${user.isActive ? 'var(--status-warning-border)' : 'var(--status-verified-border)'}`,
                            color: user.isActive ? 'var(--yellow)' : 'var(--green)',
                            borderRadius: '4px', padding: '4px 10px',
                            fontSize: '11px', cursor: 'pointer',
                          }}
                        >
                          {user.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}

                      {/* Reset password: new temporary password by email */}
                      {user.username !== currentUser.username && (
                        <button
                          onClick={() => handleResetPassword(user)}
                          className="btn-ghost"
                          style={{ padding: '4px 10px', fontSize: '11px' }}
                        >
                          Reset password
                        </button>
                      )}

                      {/* Delete */}
                      {user.username !== currentUser.username && (
                        <button
                          onClick={() => handleDelete(user)}
                          style={{
                            background: 'var(--red-bg)', border: '1px solid var(--status-tampered-border)',
                            color: 'var(--red)', borderRadius: '4px',
                            padding: '4px 10px', fontSize: '11px', cursor: 'pointer',
                          }}
                        >Delete</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* What each role may do */}
      <div className="card" style={{ marginTop: '1.5rem' }}>
        <h2 style={{ fontSize: '14px', fontWeight: '500', marginBottom: '1rem', color: 'var(--text2)', fontFamily: 'IBM Plex Mono, monospace', textTransform: 'uppercase' }}>Roles (based on the ToR)</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)' }}>
              {['Role', 'Office', 'ToR basis', 'Access', 'Accounts'].map(h => (
                <th key={h} style={{ textAlign: 'left', padding: '8px 10px', fontSize: '11px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', fontWeight: '400' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROLE_KEYS.map(key => (
              <tr key={key} style={{ borderBottom: '1px solid var(--border)', verticalAlign: 'top' }}>
                <td style={{ padding: '8px 10px' }}><span className={`badge ${ROLES[key].badge}`}>{ROLES[key].label}</span></td>
                <td style={{ padding: '8px 10px', color: 'var(--text2)' }}>{ROLES[key].office}</td>
                <td style={{ padding: '8px 10px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px' }}>{ROLES[key].tor}</td>
                <td style={{ padding: '8px 10px', color: 'var(--text2)', lineHeight: 1.5 }}>{ROLES[key].duties}</td>
                <td style={{ padding: '8px 10px', color: 'var(--text3)' }}>
                  {users.filter(u => normalizeRole(u.role) === key).length}{ROLES[key].unique ? ' / 1' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
