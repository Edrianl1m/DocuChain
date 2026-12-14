'use strict';

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');
const notifications = require('../services/notificationService');
const User = require('../models/User');

// ─── GET /api/notifications/stream?ticket=... (Server-Sent Events) ──
// The browser's EventSource cannot send the Authorization header, so it first
// gets a one-minute ticket (POST /stream-ticket) and opens the stream with it.
router.get('/stream', async (req, res) => {
  let payload;
  try {
    payload = jwt.verify(String(req.query.ticket || ''), process.env.JWT_SECRET);
    if (payload.purpose !== 'sse') throw new Error('wrong ticket');
  } catch {
    return res.status(401).json({ error: 'Invalid or expired ticket.' });
  }
  const account = await User.findByPk(payload.id, { attributes: ['id', 'isActive'] }).catch(() => null);
  if (!account || !account.isActive) return res.status(401).json({ error: 'Account not found.' });

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  const remove = notifications.addStream(account.id, res);
  res.write(`event: unread\ndata: ${JSON.stringify({ unread: await notifications.unreadCount(account.id) })}\n\n`);
  // Comment line every 25 s keeps proxies from closing an idle connection
  const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closed */ } }, 25000);
  req.on('close', () => { clearInterval(ping); remove(); });
});

// Everyone sees only their own notifications
router.use(authenticate);

// POST /api/notifications/stream-ticket
router.post('/stream-ticket', (req, res) => {
  const ticket = jwt.sign({ id: req.user.id, purpose: 'sse' }, process.env.JWT_SECRET, { expiresIn: '60s' });
  res.json({ ticket });
});

// GET /api/notifications?limit=30&unread=1&before=<date>
router.get('/', async (req, res) => {
  try {
    const data = await notifications.listFor(req.user.id, {
      limit: req.query.limit,
      unreadOnly: req.query.unread === '1' || req.query.unread === 'true',
      before: req.query.before,
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/notifications/unread-count (polled by the menu badge)
router.get('/unread-count', async (req, res) => {
  try {
    res.json({ unread: await notifications.unreadCount(req.user.id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/notifications/read-all
router.patch('/read-all', async (req, res) => {
  try {
    const updated = await notifications.markAllRead(req.user.id);
    res.json({ updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/notifications/:id/read  and  /:id/unread
for (const [path, read] of [['read', true], ['unread', false]]) {
  router.patch(`/:id/${path}`, async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'Unknown notification.' });
    try {
      await notifications.markRead(req.user.id, req.params.id, read);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
}

module.exports = router;
