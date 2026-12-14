import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { getDocuments, getRecords, filingLabel, healthCheck, getTamperedDocuments, downloadDocument, deleteDocument, triggerDownload, readBlobError, TAMPER_REASON_LABELS } from '../services/api'
import { StatCard, Spinner, PageHeader } from '../components/ui/Components'
import { P, can, currentUser, roleInfo } from '../constants/roles'
import RoleWelcome from '../components/RoleWelcome'
import { isResolution } from '../constants/tor'

export default function Dashboard() {
  const [docs, setDocs] = useState([])
  const [tampered, setTampered] = useState([])
  const [health, setHealth] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(null)
  const [copied, setCopied] = useState(null)
  const [filing, setFiling] = useState({}) // docId -> { recordYear, recordQuarter }
  const [records, setRecords] = useState([])

  const user = currentUser()
  const role = roleInfo(user.role)
  const canOverride = can(user, P.OVERRIDE)
  const canDelete = can(user, P.DELETE)
  const seesIntegrity = can(user, P.AUDIT) // tampered count and alert

  useEffect(() => {
    async function load() {
      try {
        const [docsRes, tamperedRes, healthRes, recordsRes] = await Promise.allSettled([
          getDocuments(),
          getTamperedDocuments(),
          healthCheck(),
          getRecords(),
        ])
        if (recordsRes.status === 'fulfilled') {
          const list = recordsRes.value.data.records || []
          setRecords(list)
          setFiling(Object.fromEntries(list.map(r => [r.docId, r])))
        }
        if (docsRes.status === 'fulfilled') setDocs(docsRes.value.data.documents || [])
        if (tamperedRes.status === 'fulfilled') setTampered(tamperedRes.value.data.tampered || [])
        if (healthRes.status === 'fulfilled') setHealth(healthRes.value.data)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  // The server re-hashes the file and checks it on the blockchain first.
  // A tampered document is blocked (409); admins may fetch it to investigate.
  async function handleDownload(doc, { inline = false } = {}) {
    setDownloading(doc.docId)
    // Open the tab now so the browser doesn't block it as a pop-up
    const tab = inline ? window.open('', '_blank') : null
    try {
      let res
      try {
        res = await downloadDocument(doc.docId, { inline })
      } catch (err) {
        const body = await readBlobError(err)
        if (err.response?.status === 409 && body.tampered) {
          markTampered(doc.docId, body.reasons)
          if (!(canOverride && body.canOverride && window.confirm(`${body.error}\n\nThis file is blocked. Open it anyway for investigation? (This is logged.)`))) {
            tab?.close()
            toast.error(canOverride ? 'Tampered — file blocked.' : 'Tampered — this file is blocked. An administrator has been notified.', { duration: 6000 })
            return
          }
          res = await downloadDocument(doc.docId, { inline, override: true })
        } else {
          throw Object.assign(err, { body })
        }
      }
      if (inline) {
        const url = URL.createObjectURL(res.data)
        if (tab) tab.location.href = url
        else window.open(url, '_blank')
        setTimeout(() => URL.revokeObjectURL(url), 60000)
      } else {
        triggerDownload(res.data, doc.filename)
      }
    } catch (err) {
      tab?.close()
      toast.error(err.body?.error || err.response?.data?.error || 'Download failed.')
    } finally {
      setDownloading(null)
    }
  }

  function markTampered(docId, reasons = []) {
    setDocs(list => list.map(d => d.docId === docId ? { ...d, tampered: true, tamperReasons: reasons } : d))
    setTampered(list => list.some(d => d.docId === docId) ? list : [...list, { ...docs.find(d => d.docId === docId), tampered: true, tamperReasons: reasons }])
  }

  async function handleDelete(docId) {
    if (!window.confirm('Deactivate this document? This cannot be undone.')) return
    try {
      await deleteDocument(docId)
      setDocs(d => d.filter(doc => doc.docId !== docId))
    } catch (err) {
      alert(err.response?.data?.error || 'Delete failed.')
    }
  }

  function copyId(docId) {
    navigator.clipboard.writeText(docId)
    setCopied(docId)
    setTimeout(() => setCopied(null), 1500)
  }

  if (loading) return <Spinner />

  return (
    <div className="animate-in">
      <PageHeader
        title="Home"
        sub={`${role.label} · ${role.office}`}
        action={can(user, P.UPLOAD) && <Link to="/upload"><button className="btn-primary">↑ Add a document</button></Link>}
      />

      {/* System status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2rem' }}>
        <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: health ? 'var(--green)' : 'var(--red)' }} />
        <span style={{ fontSize: '12px', color: 'var(--text2)', fontFamily: 'IBM Plex Mono, monospace' }}>
          {health ? 'DocuChain is working normally' : 'DocuChain cannot reach its server right now. Please try again in a few minutes or contact the administrator.'}
        </span>
        <span className={`badge ${role.badge}`} style={{ marginLeft: '8px' }} title={role.tor}>{role.label}</span>
      </div>

      {/* What this role can do, in plain words */}
      <RoleWelcome user={user} />

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '2rem' }}>
        <StatCard label="Total Documents" value={docs.length} sub={can(user, P.VIEW_CONFIDENTIAL) ? 'All records you can open' : 'Non-confidential records'} color="var(--accent)" />
        <StatCard label="Unchanged" value={docs.filter(d => !d.tampered).length} sub="Same as when they were added" color="var(--green)" />
        {seesIntegrity && <StatCard label="Tampered" value={tampered.length} sub="Changed after they were added" color={tampered.length > 0 ? 'var(--red)' : 'var(--text3)'} />}
        <StatCard label="Active" value={docs.filter(d => d.status === 'active').length} sub="In use (not withdrawn)" color="var(--purple)" />
      </div>

      {/* Tampered alert — audit roles */}
      {seesIntegrity && tampered.length > 0 && (
        <div style={{
          background: 'var(--red-bg)', border: '1px solid var(--status-tampered-border)',
          borderRadius: 'var(--radius-lg)', padding: '1rem 1.25rem',
          marginBottom: '2rem', display: 'flex', alignItems: 'center', gap: '12px',
        }}>
          <span style={{ fontSize: '20px' }}>⚠</span>
          <div>
            <div style={{ color: 'var(--red)', fontWeight: '500', marginBottom: '2px' }}>Some files were changed</div>
            <div style={{ color: 'var(--text2)', fontSize: '13px' }}>
              {tampered.length} document(s) no longer match the original that was recorded. They are blocked until someone checks them.{' '}
              <Link to="/audit" style={{ color: 'var(--red)', textDecoration: 'underline' }}>See the activity log →</Link>
            </div>
          </div>
        </div>
      )}

      {/* Records by quarter (latest year with documents) */}
      {records.length > 0 && (() => {
        const year = Math.max(...records.map(r => r.recordYear || 0))
        const inYear = records.filter(r => r.recordYear === year)
        return (
          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '15px', fontWeight: '500' }}>Records filed in {year}</h2>
              <Link to="/repository" style={{ fontSize: '12px', color: 'var(--accent)' }}>Open records →</Link>
            </div>
            <div className="dash-quarters">
              {[1, 2, 3, 4].map(q => {
                const docs = inYear.filter(r => r.recordQuarter === q)
                const resolutions = docs.filter(r => isResolution(r.docType)).length
                return (
                  <Link key={q} to={`/repository?year=${year}&quarter=${q}`} className="dash-quarter">
                    <b>Quarter {q}</b>
                    <div>{docs.length}</div>
                    <span>{docs.length ? `${resolutions} resolution${resolutions === 1 ? '' : 's'} · ${docs.length - resolutions} other` : 'Nothing filed'}</span>
                  </Link>
                )
              })}
            </div>
          </div>
        )
      })()}

      {/* Documents table */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h2 style={{ fontSize: '15px', fontWeight: '500' }}>
            {can(user, P.VIEW_CONFIDENTIAL) ? 'All Documents' : 'Documents (non-confidential)'}
          </h2>
          <Link to="/search" style={{ fontSize: '12px', color: 'var(--accent)' }}>Search →</Link>
        </div>

        {docs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text3)' }}>
            <div style={{ fontSize: '32px', marginBottom: '0.75rem', opacity: 0.3 }}>◈</div>
            <div style={{ color: 'var(--text2)', marginBottom: '4px' }}>No documents yet</div>
            {can(user, P.UPLOAD)
              ? <Link to="/upload" style={{ fontSize: '13px', color: 'var(--accent)' }}>Add your first document →</Link>
              : <div style={{ fontSize: '13px' }}>Documents appear here once the Board Secretary or College Secretary adds them.</div>}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {['File', 'Office', 'Type', 'Filed under', 'Added by', 'Date added', 'Status', 'Reference ID', 'Actions'].map(h => (
                    <th key={h} style={{
                      textAlign: 'left', padding: '8px 12px',
                      fontSize: '11px', color: 'var(--text3)',
                      fontFamily: 'IBM Plex Mono, monospace', fontWeight: '400',
                      borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap'
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {docs.map((doc, i) => (
                  <tr key={doc.docId || i}
                    style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.1s' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--bg3)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: '10px 12px', fontSize: '13px', color: 'var(--text)', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <Link to={`/documents/${doc.docId}`} title="Details and version history" style={{ color: 'var(--text)', textDecoration: 'none', borderBottom: '1px dotted var(--text3)' }}>{doc.filename}</Link>
                      {doc.versionHistory?.length > 1 && <span className="badge badge-purple" style={{ marginLeft: '6px', fontSize: '10px' }}>v{doc.versionHistory.length}</span>}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <span className="badge badge-blue">{doc.department}</span>
                    </td>
                    <td style={{ padding: '10px 12px', color: 'var(--text2)', fontSize: '12px' }}>{doc.docType}</td>
                    <td style={{ padding: '10px 12px', fontSize: '12px', whiteSpace: 'nowrap' }}>
                      {filing[doc.docId]
                        ? <Link to={`/repository?year=${filing[doc.docId].recordYear}&quarter=${filing[doc.docId].recordQuarter}`} style={{ color: 'var(--brand-primary)', textDecoration: 'none' }}>{filingLabel(filing[doc.docId].recordYear, filing[doc.docId].recordQuarter)}</Link>
                        : <span style={{ color: 'var(--text3)' }}>—</span>}
                    </td>
                    <td style={{ padding: '10px 12px', color: 'var(--text2)', fontSize: '12px' }}>{doc.uploader}</td>
                    <td style={{ padding: '10px 12px', color: 'var(--text3)', fontSize: '11px', fontFamily: 'IBM Plex Mono, monospace', whiteSpace: 'nowrap' }}>
                      {doc.registeredAt?.slice(0, 10)}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {doc.tampered
                        ? <span className="badge badge-red" title={`Changed after it was added: ${(doc.tamperReasons || []).map(r => TAMPER_REASON_LABELS[r] || r).join(', ')}`}>⚠ Tampered</span>
                        : <span className="badge badge-green" title="Still the same as when it was added">✓ Unchanged</span>
                      }
                      {doc.tampered && doc.tamperReasons?.length > 0 && (
                        <div style={{ fontSize: '10px', color: 'var(--red)', marginTop: '3px' }}>{doc.tamperReasons.map(r => TAMPER_REASON_LABELS[r] || r).join(', ')}</div>
                      )}
                    </td>
                    {/* Doc ID with copy button */}
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '10px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace' }}>
                          {doc.docId?.slice(0, 8)}...
                        </span>
                        <button
                          onClick={() => copyId(doc.docId)}
                          style={{
                            background: copied === doc.docId ? 'var(--green-bg)' : 'var(--bg4)',
                            border: '1px solid var(--border)',
                            color: copied === doc.docId ? 'var(--green)' : 'var(--text3)',
                            borderRadius: '4px', padding: '2px 6px',
                            fontSize: '10px', cursor: 'pointer',
                          }}
                        >
                          {copied === doc.docId ? '✓' : 'copy'}
                        </button>
                      </div>
                    </td>
                    {/* Actions */}
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {/* The server only lists documents this role may open */}
                        <button
                          onClick={() => handleDownload(doc, { inline: true })}
                          disabled={downloading === doc.docId}
                          title="Open in a new tab (integrity-checked first)"
                          style={{
                            background: 'var(--bg4)', border: '1px solid var(--border)',
                            color: 'var(--text2)', borderRadius: '4px',
                            padding: '4px 10px', fontSize: '11px', cursor: 'pointer',
                            opacity: downloading === doc.docId ? 0.5 : 1,
                          }}
                        >
                          View
                        </button>
                        <button
                          onClick={() => handleDownload(doc)}
                          disabled={downloading === doc.docId}
                          style={{
                            background: 'var(--bg4)', border: '1px solid var(--border)',
                            color: 'var(--accent)', borderRadius: '4px',
                            padding: '4px 10px', fontSize: '11px', cursor: 'pointer',
                            opacity: downloading === doc.docId ? 0.5 : 1,
                          }}
                        >
                          {downloading === doc.docId ? '...' : '↓ Download'}
                        </button>
                        <Link to={`/documents/${doc.docId}`} title="Details, version history and new version upload"
                          style={{ background: 'var(--bg4)', border: '1px solid var(--border)', color: 'var(--text2)', borderRadius: '4px', padding: '4px 10px', fontSize: '11px', textDecoration: 'none', whiteSpace: 'nowrap' }}>
                          Versions
                        </Link>
                        {/* Delete: System Administrator only */}
                        {canDelete && (
                          <button
                            onClick={() => handleDelete(doc.docId)}
                            style={{
                              background: 'var(--red-bg)', border: '1px solid var(--status-tampered-border)',
                              color: 'var(--red)', borderRadius: '4px',
                              padding: '4px 10px', fontSize: '11px', cursor: 'pointer',
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
