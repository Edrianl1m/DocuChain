import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, FilePlus2, FileStack, ShieldAlert, FolderInput, Globe, UserCog, MailCheck, ClipboardList } from 'lucide-react'
import { getNotifications, markNotificationRead, markNotificationUnread, markAllNotificationsRead } from '../services/api'
import { onLive, refreshUnread } from '../services/liveNotifications'
import { PageHeader, Alert, Spinner, EmptyState } from '../components/ui/Components'

const ICONS = {
  document_added: FilePlus2,
  new_version: FileStack,
  tamper_alert: ShieldAlert,
  altered_copy: ShieldAlert,
  filing_changed: FolderInput,
  publication_changed: Globe,
  account: UserCog,
  email: MailCheck,
  report: ClipboardList,
}

const announceNotificationChange = refreshUnread

export function timeAgo(value) {
  const s = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const d = Math.round(h / 24)
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`
  return new Date(value).toLocaleDateString()
}

export default function Notifications() {
  const [items, setItems] = useState([])
  const [unread, setUnread] = useState(0)
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function load(unreadOnly = onlyUnread) {
    try {
      const res = await getNotifications({ limit: 100, ...(unreadOnly ? { unread: 1 } : {}) })
      setItems(res.data.notifications)
      setUnread(res.data.unread)
      setError('')
    } catch (err) {
      setError(err.response?.data?.error || 'Notifications could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(onlyUnread) }, [onlyUnread])
  // New ones are pushed by the server and appear at the top at once (no refresh)
  useEffect(() => {
    const offNew = onLive('notification', n => setItems(list => (list.some(x => x.id === n.id) ? list : [n, ...list])))
    const offUnread = onLive('unread', d => setUnread(d.unread))
    return () => { offNew(); offUnread() }
  }, [])

  async function toggleRead(e, n) {
    e.stopPropagation()
    try {
      if (n.isRead) await markNotificationUnread(n.id)
      else await markNotificationRead(n.id)
      setItems(list => list.map(x => (x.id === n.id ? { ...x, isRead: !n.isRead } : x)).filter(x => !onlyUnread || !x.isRead || x.id === n.id))
      announceNotificationChange()
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update it.')
    }
  }

  async function open(n) {
    if (!n.isRead) {
      try { await markNotificationRead(n.id) } catch { /* still open it */ }
      announceNotificationChange()
    }
    if (n.link) navigate(n.link)
    else setItems(list => list.map(x => (x.id === n.id ? { ...x, isRead: true } : x)))
  }

  async function readAll() {
    try {
      await markAllNotificationsRead()
      announceNotificationChange()
      load()
    } catch (err) {
      setError(err.response?.data?.error || 'Could not mark them as read.')
    }
  }

  if (loading) return <Spinner />

  return (
    <div className="animate-in">
      <PageHeader
        title="Notifications"
        sub="Things that happened in DocuChain that concern you. New ones appear here by themselves; integrity alerts were also emailed to you."
        action={unread > 0 && <button className="btn-ghost" onClick={readAll}>Mark all as read</button>}
      />
      {error && <Alert type="error">{error}</Alert>}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
        <div className="notif-tabs">
          <button className={!onlyUnread ? 'is-active' : ''} onClick={() => setOnlyUnread(false)}>All</button>
          <button className={onlyUnread ? 'is-active' : ''} onClick={() => setOnlyUnread(true)}>Unread ({unread})</button>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {items.length === 0 ? (
          <EmptyState icon={<Bell size={28} />} message={onlyUnread ? 'No unread notifications' : 'No notifications yet'} sub="You will see new documents, new versions, integrity alerts and changes to your account here." />
        ) : (
          <div className="notif-list">
            {items.map(n => {
              const Icon = ICONS[n.type] || Bell
              return (
                <div key={n.id} role="button" tabIndex={0} className={`notif-item${n.isRead ? '' : ' is-unread'}`} onClick={() => open(n)} onKeyDown={e => { if (e.key === 'Enter') open(n) }}>
                  <span className={`notif-icon level-${n.level || 'info'}`}><Icon size={17} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <div className="notif-title">{n.title}</div>
                    {n.message && <div className="notif-message">{n.message}</div>}
                    <div className="notif-meta">
                      {timeAgo(n.createdAt)}{n.emailed ? ' · also emailed' : ''}{n.isRead ? '' : ' · new'}
                    </div>
                  </span>
                  <button className="link-button notif-toggle" onClick={e => toggleRead(e, n)} title={n.isRead ? 'Mark as unread' : 'Mark as read'}>
                    {n.isRead ? 'Mark as unread' : 'Mark as read'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
