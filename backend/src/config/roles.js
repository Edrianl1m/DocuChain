'use strict';

/**
 * DocuChain — user roles
 *
 * The roles follow the offices named in the DNSC Revised Organizational
 * Structure and Terms of Reference (2025):
 *  - Office of the Board Secretary (OBS), ToR 2.2: agenda, minutes,
 *    referendums, excerpts, certifications, "a full and accurate record of all
 *    Board proceedings", furnishes offices with the Board's resolutions,
 *    systematic filing and safekeeping of Board records.
 *  - College Secretarial Affairs Unit (SAU), ToR 1.3.3.1: notices and
 *    resolutions of the Councils, their minutes, memoranda, circulars and
 *    bulletins; custody of classified records; excerpts and certifications.
 *  - Board of Trustees, ToR 1.2-1.3 and 2.2.1/2.2.3/2.2.8: receives the
 *    agenda, minutes and data prepared by the Board Secretary.
 *  - Internal Audit Services Unit (IASU), ToR 1.3.1.1.16: oversees controls
 *    and monitoring related to security and compliance.
 *  - Public Information Unit (PIU), ToR 1.3.2.1.2 / 1.3.2.1.5: official
 *    announcements; co-administrator of the College website.
 *  - Offices, divisions and units, ToR 2.2.6: furnished with the resolutions
 *    passed by the Board.
 *  - College President, ToR 1.1 / 1.2.1 / 2.2.1 / 1.3.3.1.2-3: Vice-Chairperson
 *    of the Board (presides when the Chair is absent), chief executive, the
 *    agenda is prepared in consultation with the President, chairs the
 *    Councils and attests their minutes, signs memoranda and circulars, and
 *    directs the Board Secretary (2.2.12), the IASU (1.3.1.1.17) and the PIU
 *    (1.3.2.1.2). One person: only one active account may hold this role.
 *  - System Administrator: keeps DocuChain itself running (accounts,
 *    maintenance); not a records office in the ToR.
 *
 * Keep in sync with frontend/src/constants/roles.js.
 */

const P = {
  UPLOAD: 'documents.upload',               // register new documents / new versions
  EDIT_ALL: 'documents.editAll',            // new version, re-file, edit details of any document (else own uploads)
  VIEW_CONFIDENTIAL: 'documents.viewConfidential',
  CLASSIFY: 'documents.classify',           // mark a document confidential / not confidential
  DELETE: 'documents.delete',
  OVERRIDE: 'documents.override',           // open a blocked (tampered) file to investigate
  PUBLISH: 'publishing.manage',             // put resolutions on / off the public page
  ACCESS_LOG: 'publishing.accessLog',       // who viewed / downloaded public resolutions
  AUDIT: 'audit.view',                      // Audit Trail, integrity logs and scans
  SCAN: 'integrity.scan',                   // run the integrity scan now
  ANCHOR: 'integrity.anchor',
  ANALYTICS: 'analytics.view',
  USERS: 'users.manage',
  REINDEX: 'search.reindex',
};

// Document types the College Secretary (SAU, ToR 1.3.3.1) issues. Board
// Resolutions, Referendums, the Board agenda and Board reports are the Board
// Secretary's (ToR 2.2).
const SAU_DOC_TYPES = [
  'Council Resolution', 'Memorandum', 'Circular', 'Bulletin',
  'Notice of Meeting', 'Minutes of Meeting', 'Excerpt of Minutes', "Secretary's Certificate", 'Other',
];

const ROLES = {
  admin: {
    label: 'System Administrator',
    office: 'ICT / system maintenance',
    tor: 'Not a ToR records office; maintains DocuChain',
    permissions: Object.values(P),
    docTypes: null, // all
  },
  college_president: {
    label: 'College President',
    office: 'Office of the President',
    tor: 'ToR 1.1, 1.2.1, 2.2.1, 2.2.12, 1.3.3.1.2',
    // Oversight, read-only: the secretaries prepare the documents for signature
    permissions: [P.VIEW_CONFIDENTIAL, P.AUDIT, P.ANALYTICS, P.ACCESS_LOG],
    docTypes: [],
    unique: true,
  },
  board_secretary: {
    label: 'Board Secretary',
    office: 'Office of the Board Secretary (OBS)',
    tor: 'ToR 2.2',
    permissions: [P.UPLOAD, P.EDIT_ALL, P.VIEW_CONFIDENTIAL, P.CLASSIFY, P.PUBLISH, P.ACCESS_LOG, P.AUDIT, P.ANALYTICS],
    docTypes: null,
  },
  college_secretary: {
    label: 'College Secretary',
    office: 'College Secretarial Affairs Unit (SAU)',
    tor: 'ToR 1.3.3.1',
    permissions: [P.UPLOAD, P.VIEW_CONFIDENTIAL, P.CLASSIFY],
    docTypes: SAU_DOC_TYPES,
  },
  board_member: {
    label: 'Board of Trustees Member',
    office: 'Board of Trustees',
    tor: 'ToR 1.2-1.3, 2.2.1, 2.2.3, 2.2.8',
    permissions: [P.VIEW_CONFIDENTIAL],
    docTypes: [],
  },
  internal_auditor: {
    label: 'Internal Auditor',
    office: 'Internal Audit Services Unit (IASU)',
    tor: 'ToR 1.3.1.1.16',
    permissions: [P.AUDIT, P.SCAN, P.ANALYTICS, P.ACCESS_LOG],
    docTypes: [],
  },
  public_info: {
    label: 'Public Information Officer',
    office: 'Public Information Unit (PIU)',
    tor: 'ToR 1.3.2.1.2, 1.3.2.1.5',
    permissions: [P.PUBLISH, P.ACCESS_LOG],
    docTypes: [],
  },
  office_staff: {
    label: 'Office Staff',
    office: 'Offices, divisions and units',
    tor: 'ToR 2.2.6',
    permissions: [],
    docTypes: [],
  },
};

const ROLE_KEYS = Object.keys(ROLES);
// Roles only one active account may hold
const UNIQUE_ROLES = ROLE_KEYS.filter(k => ROLES[k].unique);
const DEFAULT_ROLE = 'office_staff';
// Accounts created before roles existed: "user" could upload, so it maps to
// the uploading records role.
const LEGACY_ROLES = { user: 'board_secretary' };

function normalizeRole(role) {
  if (ROLES[role]) return role;
  return LEGACY_ROLES[role] || DEFAULT_ROLE;
}

function can(user, permission) {
  if (!user) return false;
  return ROLES[normalizeRole(user.role)].permissions.includes(permission);
}

/** Document types this user may register (null = every type). */
function allowedDocTypes(user) {
  return ROLES[normalizeRole(user?.role)].docTypes;
}

function canUploadType(user, docType) {
  if (!can(user, P.UPLOAD)) return false;
  const types = allowedDocTypes(user);
  return types === null || types.includes(docType);
}

/** May this user see this document? `confidential` comes from document_publications. */
function canView(user, confidential) {
  return !confidential || can(user, P.VIEW_CONFIDENTIAL);
}

/** New version, re-file, edit details: any document, or the user's own uploads. */
function canEdit(user, ledgerDoc) {
  if (can(user, P.EDIT_ALL)) return true;
  return can(user, P.UPLOAD) && !!ledgerDoc && ledgerDoc.uploader === user.username;
}

function describe(role) {
  const r = ROLES[normalizeRole(role)];
  return { key: normalizeRole(role), label: r.label, office: r.office, tor: r.tor, permissions: r.permissions, docTypes: r.docTypes, unique: !!r.unique };
}

module.exports = {
  P, ROLES, ROLE_KEYS, UNIQUE_ROLES, DEFAULT_ROLE, LEGACY_ROLES, SAU_DOC_TYPES,
  normalizeRole, can, allowedDocTypes, canUploadType, canView, canEdit, describe,
};
