// User roles from the DNSC Revised Organizational Structure and Terms of
// Reference (2025). Keep in sync with backend/src/config/roles.js.
// The server checks every permission again; these only shape the menus and
// buttons.

export const P = {
  UPLOAD: 'documents.upload',
  EDIT_ALL: 'documents.editAll',
  VIEW_CONFIDENTIAL: 'documents.viewConfidential',
  CLASSIFY: 'documents.classify',
  DELETE: 'documents.delete',
  OVERRIDE: 'documents.override',
  PUBLISH: 'publishing.manage',
  ACCESS_LOG: 'publishing.accessLog',
  AUDIT: 'audit.view',
  SCAN: 'integrity.scan',
  ANCHOR: 'integrity.anchor',
  ANALYTICS: 'analytics.view',
  USERS: 'users.manage',
  REINDEX: 'search.reindex',
}

export const SAU_DOC_TYPES = [
  'Council Resolution', 'Memorandum', 'Circular', 'Bulletin',
  'Notice of Meeting', 'Minutes of Meeting', 'Excerpt of Minutes', "Secretary's Certificate", 'Other',
]

export const ROLES = {
  admin: {
    label: 'System Administrator', short: 'Admin', office: 'ICT / system maintenance',
    tor: 'Maintains DocuChain (not a ToR records office)',
    duties: 'Everything, plus user accounts, deleting documents, opening a blocked file to investigate.',
    you: "You keep DocuChain running: you can do everything, including managing user accounts.",
    permissions: Object.values(P), docTypes: null, badge: 'badge-blue',
  },
  college_president: {
    label: 'College President', short: 'President', office: 'Office of the President',
    tor: 'ToR 1.1, 1.2.1, 2.2.1, 2.2.12, 1.3.3.1.2',
    duties: 'Read-only oversight: every record (confidential included), Activity Log, Reports, public access log. Only one active account.',
    you: "You can open every record, including confidential ones, and review the activity log and reports. You do not add or change documents.",
    permissions: [P.VIEW_CONFIDENTIAL, P.AUDIT, P.ANALYTICS, P.ACCESS_LOG], docTypes: [], badge: 'badge-blue', unique: true,
  },
  board_secretary: {
    label: 'Board Secretary', short: 'Board Sec.', office: 'Office of the Board Secretary (OBS)',
    tor: 'ToR 2.2',
    duties: 'Uploads every document type, new versions, files and re-files any record, marks confidential, publishes resolutions, Activity Log and Reports.',
    you: "You add and file the Board's documents, keep them up to date, mark confidential ones, and post resolutions on the public website.",
    permissions: [P.UPLOAD, P.EDIT_ALL, P.VIEW_CONFIDENTIAL, P.CLASSIFY, P.PUBLISH, P.ACCESS_LOG, P.AUDIT, P.ANALYTICS], docTypes: null, badge: 'badge-purple',
  },
  college_secretary: {
    label: 'College Secretary', short: 'College Sec.', office: 'College Secretarial Affairs Unit (SAU)',
    tor: 'ToR 1.3.3.1',
    duties: 'Uploads council resolutions, notices, minutes, memoranda, circulars, bulletins, excerpts and certificates; edits own uploads; sees confidential records.',
    you: "You add council resolutions, notices, minutes, memoranda, circulars, bulletins and certificates, and you can open confidential records.",
    permissions: [P.UPLOAD, P.VIEW_CONFIDENTIAL, P.CLASSIFY], docTypes: SAU_DOC_TYPES, badge: 'badge-purple',
  },
  board_member: {
    label: 'Board of Trustees Member', short: 'Trustee', office: 'Board of Trustees',
    tor: 'ToR 1.2-1.3, 2.2.1, 2.2.3, 2.2.8',
    duties: 'Read-only: views, searches, downloads and verifies every record, confidential included.',
    you: "You can open, search, download and check every Board record, including confidential ones.",
    permissions: [P.VIEW_CONFIDENTIAL], docTypes: [], badge: 'badge-yellow',
  },
  internal_auditor: {
    label: 'Internal Auditor', short: 'Auditor', office: 'Internal Audit Services Unit (IASU)',
    tor: 'ToR 1.3.1.1.16',
    duties: 'Read-only Activity Log and integrity checks, runs a check of all files, Reports, public access log. No uploads, no confidential files.',
    you: "You review the activity log and reports and can run a check of all files. You cannot add documents or open confidential files.",
    permissions: [P.AUDIT, P.SCAN, P.ANALYTICS, P.ACCESS_LOG], docTypes: [], badge: 'badge-yellow',
  },
  public_info: {
    label: 'Public Information Officer', short: 'PIO', office: 'Public Information Unit (PIU)',
    tor: 'ToR 1.3.2.1.2, 1.3.2.1.5',
    duties: 'Manages the Public Website: publishes or hides non-confidential resolutions and edits their public details; public access log.',
    you: "You choose which resolutions appear on the public website and write their public titles and summaries.",
    permissions: [P.PUBLISH, P.ACCESS_LOG], docTypes: [], badge: 'badge-green',
  },
  office_staff: {
    label: 'Office Staff', short: 'Staff', office: 'Offices, divisions and units',
    tor: 'ToR 2.2.6',
    duties: 'Read-only: views, searches, downloads and verifies non-confidential records.',
    you: "You can open, search, download and check the College's non-confidential records.",
    permissions: [], docTypes: [], badge: 'badge-green',
  },
}

export const ROLE_KEYS = Object.keys(ROLES)
export const DEFAULT_ROLE = 'office_staff'
const LEGACY = { user: 'board_secretary' }

export const normalizeRole = role => (ROLES[role] ? role : LEGACY[role] || DEFAULT_ROLE)
export const roleInfo = role => ROLES[normalizeRole(role)]

export function currentUser() {
  try { return JSON.parse(localStorage.getItem('user') || '{}') } catch { return {} }
}

export function can(user, permission) {
  if (!user || !user.role) return false
  return roleInfo(user.role).permissions.includes(permission)
}

// New version / re-file / edit details: any document, or the user's own uploads
export function canEdit(user, doc) {
  if (can(user, P.EDIT_ALL)) return true
  return can(user, P.UPLOAD) && !!doc && doc.uploader === user.username
}

// Document type groups (from constants/tor.jsx) limited to what the role may upload
export function uploadableGroups(user, groups) {
  const types = roleInfo(user?.role).docTypes
  if (types === null) return groups
  return groups
    .map(g => ({ ...g, items: g.items.filter(i => types.includes(i)) }))
    .filter(g => g.items.length)
}
