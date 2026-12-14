'use strict';

const express = require('express');
const router = express.Router();
const { authenticate, requirePermission } = require('../middleware/auth');
const { P } = require('../config/roles');
const activity = require('../services/activityService');

// Activity Log roles only: Administrator, College President, Board Secretary, Internal Auditor
router.use(authenticate, requirePermission(P.AUDIT));

// GET /api/activity?q=&module=&action=&status=&role=&username=&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&limit=50
router.get('/', async (req, res) => {
  try {
    res.json(await activity.list(req.query));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/filters', async (req, res) => {
  try {
    res.json(await activity.filters());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/activity/verify — recompute the hash chain
router.get('/verify', async (req, res) => {
  try {
    const result = await activity.verifyChain();
    activity.log({ req, action: 'activity_log_checked', module: 'system', description: `Checked the activity log: ${result.message}`, status: result.ok ? 'success' : 'warning' });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
