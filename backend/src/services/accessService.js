'use strict';

/**
 * DocuChain — who may see which document.
 * Every role sees every document except confidential ones, which only roles
 * with documents.viewConfidential see (Board Secretary, College Secretary,
 * Board of Trustees members, System Administrator). The confidential flag is
 * kept in document_publications (protected by the metadata hash on the ledger).
 */

const DocumentPublication = require('../models/DocumentPublication');
const roles = require('../config/roles');

async function confidentialIds() {
  const rows = await DocumentPublication.findAll({ where: { isConfidential: true }, attributes: ['docId'] });
  return new Set(rows.map(r => r.docId));
}

async function isConfidential(docId) {
  const row = await DocumentPublication.findByPk(docId, { attributes: ['docId', 'isConfidential'] });
  return !!row?.isConfidential;
}

/** Documents (anything with a docId) this user may see. */
async function filterVisible(user, docs) {
  if (roles.can(user, roles.P.VIEW_CONFIDENTIAL)) return docs;
  const hidden = await confidentialIds();
  return docs.filter(d => !hidden.has(d.docId));
}

/** null when allowed, otherwise the 403 message. */
async function viewDenied(user, docId) {
  if (roles.can(user, roles.P.VIEW_CONFIDENTIAL)) return null;
  return (await isConfidential(docId)) ? 'This document is confidential. Your role cannot open it.' : null;
}

module.exports = { confidentialIds, isConfidential, filterVisible, viewDenied };
