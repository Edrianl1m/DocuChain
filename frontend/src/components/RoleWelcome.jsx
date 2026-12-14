import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Upload, Archive, Search, ShieldCheck, Globe, ScrollText, BarChart3, Users, FileText } from 'lucide-react'
import { P, can, roleInfo } from '../constants/roles'

// "What you can do" panel on the dashboard. Plain words, one card per task
// the signed-in role is allowed to do (the same permissions the server checks).
const TASKS = [
  { perm: P.UPLOAD, to: '/upload', icon: Upload, title: 'Add a document',
    text: 'Save a new resolution, memo, minutes or certificate. DocuChain keeps a permanent record so any later change can be detected.' },
  { to: '/repository', icon: Archive, title: 'Browse records',
    text: 'Open the records filed by year and quarter, like folders in a cabinet.' },
  { to: '/search', icon: Search, title: 'Find a document',
    text: 'Type a word, a resolution number or a title to find a document quickly.' },
  { to: '/verify', icon: ShieldCheck, title: 'Check if a copy is genuine',
    text: 'Upload a copy someone gave you. DocuChain tells you if it is the original or if it was changed.' },
  { perm: P.PUBLISH, to: '/publishing', icon: Globe, title: 'Post resolutions on the public website',
    text: 'Choose which non-confidential resolutions the public can read.' },
  { perm: P.UPLOAD, notPerm: P.PUBLISH, to: '/publishing', icon: FileText, title: 'Edit your documents’ details',
    text: 'Fix the title, number, date or summary of documents you added.' },
  { perm: P.AUDIT, to: '/audit', icon: ScrollText, title: 'Review the activity log',
    text: 'See who added, opened, downloaded or checked each document, and whether any file was changed.' },
  { perm: P.ANALYTICS, to: '/analytics', icon: BarChart3, title: 'See reports',
    text: 'Charts of how documents are used: most opened, busiest days, by office.' },
  { perm: P.USERS, to: '/users', icon: Users, title: 'Manage user accounts',
    text: 'Create accounts, give each person a role, reset passwords.' },
]

const WORDS = [
  ['Blockchain record', 'A permanent entry made when a document is added. Nobody, not even the administrator, can edit or delete it, so it proves what the original looked like.'],
  ['Digital fingerprint (hash)', 'A code worked out from the file’s contents. If even one letter of the file changes, the fingerprint changes too.'],
  ['Unchanged / Tampered', 'Unchanged means the file still matches its fingerprint. Tampered means someone changed the file after it was added.'],
  ['Confidential', 'Only the President, the Board, the Board and College Secretaries and the administrator can open it. It never appears on the public website.'],
  ['Version', 'An updated copy of the same document. Older versions are kept so you can see what changed.'],
]

export default function RoleWelcome({ user }) {
  const role = roleInfo(user.role)
  const [showWords, setShowWords] = useState(false)
  const tasks = TASKS.filter(t => (!t.perm || can(user, t.perm)) && (!t.notPerm || !can(user, t.notPerm)))

  return (
    <div className="card role-welcome" style={{ marginBottom: '1.5rem' }}>
      <div style={{ marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '17px', fontWeight: 600, marginBottom: '4px' }}>Welcome, {user.username}</h2>
        <div style={{ fontSize: '13px', color: 'var(--text2)', lineHeight: 1.5 }}>
          You are signed in as <b>{role.label}</b> ({role.office}). {role.you}
        </div>
      </div>

      <div style={{ fontSize: '12px', color: 'var(--text3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>What you can do</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
        {tasks.map(t => (
          <Link key={t.title} to={t.to} className="role-task" style={{
            display: 'flex', gap: '10px', padding: '12px', borderRadius: '8px',
            border: '1px solid var(--border)', background: 'var(--bg3)', textDecoration: 'none', color: 'var(--text)',
          }}>
            <t.icon size={20} strokeWidth={2} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
            <span>
              <b style={{ display: 'block', fontSize: '13px', marginBottom: '2px' }}>{t.title}</b>
              <span style={{ fontSize: '12px', color: 'var(--text2)', lineHeight: 1.45 }}>{t.text}</span>
            </span>
          </Link>
        ))}
      </div>

      <button className="btn-ghost" onClick={() => setShowWords(s => !s)} style={{ marginTop: '12px', fontSize: '12px', padding: '5px 12px' }}>
        {showWords ? 'Hide' : 'What do these words mean?'}
      </button>
      {showWords && (
        <dl style={{ marginTop: '10px', fontSize: '13px', lineHeight: 1.5 }}>
          {WORDS.map(([term, meaning]) => (
            <div key={term} style={{ marginBottom: '8px' }}>
              <dt style={{ fontWeight: 600 }}>{term}</dt>
              <dd style={{ margin: 0, color: 'var(--text2)' }}>{meaning}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
