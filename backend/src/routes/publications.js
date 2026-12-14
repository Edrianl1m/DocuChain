'use strict';

const express = require('express');
const { notifyLater } = require('../services/notificationService');
const activity = require('../services/activityService');
const DocumentPublicationModel = () => require('../models/DocumentPublication');
const router = express.Router();
const { authenticate, requirePermission } = require('../middleware/auth');
const roles = require('../config/roles');
const access = require('../services/accessService');

const { P } = roles;
const blockchain = require('../services/blockchainService');
const publication = require('../services/publicationService');

// ─── GET /api/publications ───────────────────────────────────────
// Publishing roles and the Board Secretary: every record they may see |
// College Secretary: records of their own uploads
router.get('/', authenticate, requirePermission(P.PUBLISH, P.UPLOAD), async (req, res) => {
  try {
    const publications = await access.filterVisible(req.user, await publication.listForStaff(req.user));
    res.json({ publications });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/publications/access-log ────────────────────────────
// Who viewed, downloaded or verified public resolutions
// (PIO, Board Secretary, Internal Auditor, Administrator)
router.get('/access-log', authenticate, requirePermission(P.ACCESS_LOG), async (req, res) => {
  try {
    const logs = await publication.listAccessLog(parseInt(req.query.limit) || 100);
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── PUT /api/publications/:id ───────────────────────────────────
// Publish, hide or edit the public details of a document.
//  - uploader / Board Secretary / Administrator: details; confidential flag
//    with documents.classify; public switch with publishing.manage
//  - Public Information Officer: public switch and public details of
//    non-confidential documents (cannot change the classification)
router.put('/:id', authenticate, requirePermission(P.PUBLISH, P.UPLOAD), async (req, res) => {
  try {
    const ledgerDoc = await blockchain.getDocument(req.params.id);
    const owner = roles.canEdit(req.user, ledgerDoc);
    const publisher = roles.can(req.user, P.PUBLISH);
    if (!owner && !publisher) {
      return res.status(403).json({ error: 'Only the uploader, the Board Secretary or the Public Information Officer can change this document.' });
    }
    const confidential = await access.isConfidential(ledgerDoc.docId);
    if (confidential && !roles.can(req.user, P.VIEW_CONFIDENTIAL)) {
      return res.status(403).json({ error: 'This document is confidential. Your role cannot change it.' });
    }

    const wasPublic = !!(await DocumentPublicationModel().findByPk(ledgerDoc.docId, { attributes: ['docId', 'isPublic'] }))?.isPublic;
    const { isPublic, isConfidential, title, resolutionNumber, resolutionDate, summary } = req.body;
    const fields = { title, resolutionNumber, resolutionDate, summary };
    if (publisher) fields.isPublic = isPublic;
    if (owner && roles.can(req.user, P.CLASSIFY)) fields.isConfidential = isConfidential;
    const saved = await publication.savePublication(
      ledgerDoc,
      fields,
      req.user.username,
      { isAdmin: req.user.role === 'admin' }
    );
    activity.log({ req, action: wasPublic !== !!saved.isPublic ? (saved.isPublic ? 'resolution_published' : 'resolution_unpublished') : 'publication_details_edited', module: 'publishing', description: wasPublic !== !!saved.isPublic ? `${saved.isPublic ? 'Posted' : 'Removed'} "${saved.title || ledgerDoc.filename}" ${saved.isPublic ? 'on' : 'from'} the public website.` : `Edited the public details of "${saved.title || ledgerDoc.filename}"${saved.isConfidential ? ' (confidential)' : ''}.`, targetId: ledgerDoc.docId });
    if (wasPublic !== !!saved.isPublic) {
      notifyLater({
        type: 'publication_changed',
        level: saved.isPublic ? 'success' : 'info',
        title: saved.isPublic ? `Posted on the public website: ${saved.title || ledgerDoc.filename}` : `Removed from the public website: ${saved.title || ledgerDoc.filename}`,
        message: `${req.user.username} ${saved.isPublic ? 'posted this resolution on' : 'removed this resolution from'} the public website.`,
        link: saved.isPublic ? `/public/resolutions/${ledgerDoc.docId}` : '/publishing',
        docId: ledgerDoc.docId,
        actor: req.user.username,
        permissions: [P.PUBLISH],
        usernames: [ledgerDoc.uploader],
      });
    }
    res.json({
      message: saved.isPublic ? 'Document is now on the public page.' : 'Document is hidden from the public page.',
      publication: saved,
    });
  } catch (err) {
    console.error('[Publication Error]', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
});

module.exports = router;
