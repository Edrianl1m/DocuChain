import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { getActivityLogs, getActivityFilters, verifyActivityLog } from '../services/api'
import { ROLES, ROLE_KEYS, roleInfo } from '../constants/roles'
import { EmptyState } from './ui/Components'
import { onLive } from '../services/liveNotifications'

const STATUS_BADGE = { success: 'badge-green', failed: 'badge-red', warning: 'badge-yellow', pending: 'badge-yellow' }
const mono = { fontFamily: 'IBM Plex Mono, monospace' }
const fmt = d => new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'medium' })
const label = a => a.replace(/_/g, ' ')
const EMPTY = { q: '', module: '', action: '', status: '', role: '', from: '', to: '' }

// Activity log of every user action: who (name + role), what, which module,
// when and the result. Add-only and protected by a hash chain.
export default function ActivityLogPanel() {
  const [filters, setFilters] = useState(EMPTY)
  const [applied, setApplied] = useState(EMPTY)
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ logs: [], total: 0, pages: 1 })
  const [options, setOptions] = useState({ modules: {}, actions: [] })
  const [loading, setLoading] = useState(true)
  const [chain, setChain] = useState(null)

  async function load(p = page, f = applied) {
    setLoading(true)
    try {
      const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
      const res = await getActivityLogs({ ...params, page: p, limit: 50 })
      setData(res.data)
    } catch (err) {
      toast.error(err.response?.data?.error || 'The activity log could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { getActivityFilters().then(r => setOptions(r.data)).catch(() => {}) }, [])
  useEffect(() => { load(page, applied) }, [page, applied])
  // A notification usually means something new was logged: refresh the first page
  useEffect(() => onLive('notification', () => { if (page === 1) load(1, applied) }), [page, applied])

  function apply(e) {
    e?.preventDefault()
    setPage(1)
    setApplied({ ...filters })
  }

  function clear() {
    setFilters(EMPTY)
    setPage(1)
    setApplied(EMPTY)
  }

  async function checkChain() {
    try {
      const res = await verifyActivityLog()
      setChain(res.data)
    } catch (err) {
      toast.error(err.response?.data?.error || 'The check could not run.')
    }
  }

  const set = key => e => setFilters(f => ({ ...f, [key]: e.target.value }))

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '1rem', flexWrap: 'wrap' }}>
        <p style={{ fontSize: '13px', color: 'var(--text2)', margin: 0 }}>
          Every sign-in, account change and document action is recorded here automatically. Entries cannot be edited or deleted.
        </p>
        <button className="btn-ghost" onClick={checkChain} title="Recompute the hash chain of all entries">Check that the log is unchanged</button>
      </div>
      {chain && (
        <div style={{ fontSize: '13px', padding: '10px 14px', borderRadius: 'var(--radius)', marginBottom: '1rem',
          background: chain.ok ? 'var(--green-bg)' : 'var(--red-bg)', color: chain.ok ? 'var(--green)' : 'var(--red)',
          border: `1px solid ${chain.ok ? 'var(--status-verified-border)' : 'var(--status-tampered-border)'}` }}>
          {chain.ok ? '✓ ' : '⚠ '}{chain.message}
        </div>
      )}

      <form className="activity-filters" onSubmit={apply}>
        <div>
          <label>SEARCH</label>
          <input placeholder="Name, action or description" value={filters.q} onChange={set('q')} />
        </div>
        <div>
          <label>MODULE</label>
          <select value={filters.module} onChange={set('module')}>
            <option value="">All</option>
            {Object.entries(options.modules || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label>ROLE</label>
          <select value={filters.role} onChange={set('role')}>
            <option value="">All</option>
            {ROLE_KEYS.map(k => <option key={k} value={k}>{ROLES[k].label}</option>)}
          </select>
        </div>
        <div>
          <label>RESULT</label>
          <select value={filters.status} onChange={set('status')}>
            <option value="">All</option>
            <option value="success">Success</option>
            <option value="failed">Failed</option>
            <option value="warning">Warning</option>
            <option value="pending">Pending</option>
          </select>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          <div><label>FROM</label><input type="date" value={filters.from} onChange={set('from')} /></div>
          <div><label>TO</label><input type="date" value={filters.to} onChange={set('to')} /></div>
        </div>
        <button type="submit" className="btn-primary" style={{ padding: '9px 14px' }}>Filter</button>
        <button type="button" className="btn-ghost" style={{ padding: '9px 14px' }} onClick={clear}>Clear</button>
      </form>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {!loading && data.logs.length === 0 ? (
          <EmptyState icon="◈" message="No activity found" sub="Try other filters." />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {['Date and time', 'User', 'Role', 'Action', 'Module', 'Description', 'Result'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 12px', fontSize: '11px', color: 'var(--text3)', ...mono, fontWeight: 400, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.logs.map(l => (
                <tr key={l.id} style={{ borderBottom: '1px solid var(--border)', verticalAlign: 'top', opacity: loading ? 0.5 : 1 }}>
                  <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', fontSize: '12px', color: 'var(--text2)', ...mono }}>{fmt(l.createdAt)}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 600 }}>{l.username || '—'}</td>
                  <td style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text2)' }}>{l.role ? roleInfo(l.role).label : (l.username === 'system' ? 'System' : '—')}</td>
                  <td style={{ padding: '10px 12px', textTransform: 'capitalize', whiteSpace: 'nowrap' }}>{label(l.action)}</td>
                  <td style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text2)', whiteSpace: 'nowrap' }}>{options.modules?.[l.module] || l.module}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--text2)', lineHeight: 1.5, minWidth: '260px' }}>{l.description}</td>
                  <td style={{ padding: '10px 12px' }}><span className={`badge ${STATUS_BADGE[l.status] || 'badge-yellow'}`} style={{ textTransform: 'capitalize' }}>{l.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', fontSize: '12px', color: 'var(--text3)' }}>
        <span>{data.total} entr{data.total === 1 ? 'y' : 'ies'}</span>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <button className="btn-ghost" style={{ padding: '5px 10px' }} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Newer</button>
          <span>Page {data.page || page} of {data.pages}</span>
          <button className="btn-ghost" style={{ padding: '5px 10px' }} disabled={page >= data.pages} onClick={() => setPage(p => p + 1)}>Older →</button>
        </div>
      </div>
    </div>
  )
}
