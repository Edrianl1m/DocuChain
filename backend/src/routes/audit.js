'use strict';

const express = require('express');
const router = express.Router();
const { authenticate, requirePermission } = require('../middleware/auth');
const { P } = require('../config/roles');
const access = require('../services/accessService');
const { getTamperedDocuments, getAllDocuments } = require('../services/blockchainService');

router.get('/tampered', authenticate, async (req, res) => {
  try {
    const tampered = await access.filterVisible(req.user, await getTamperedDocuments());
    res.json({ tampered });
  } catch (err) {
    console.error('[Audit Error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Audit Trail: Board Secretary, Internal Auditor, System Administrator
router.get('/', authenticate, requirePermission(P.AUDIT), async (req, res) => {
  try {
    const documents = await access.filterVisible(req.user, await getAllDocuments());
    res.json({ documents });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;