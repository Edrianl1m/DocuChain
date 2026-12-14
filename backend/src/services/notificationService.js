'use strict';

/**
 * DocuChain — notifications.
 * Something happens (a document was added, a file failed its integrity check,
 * a role was changed...) → one notification per person who should know, based
 * on their role. Confidential documents only notify roles that may open them.
 * Integrity alerts are also emailed to people with a confirmed email address.
 * Notifying never breaks the action that caused it: errors are only logged.
 */

const { Op } = require('sequelize');
const Notification = require('../models/Notification');
const User = require('../models/User');
const roles = require('../config/roles');
const email = require('./emailService');

const { P } = roles;
const KEEP_DAYS = 90;

// ─── Real-time delivery (Server-Sent Events) ─────────────────────
// Each open DocuChain tab keeps one /api/notifications/stream connection;
// a new notification is pushed to it at once (no page refresh).
const streams = new Map(); // userId -> Set<res>

function addStream(userId, res) {
  if (!streams.has(userId)) streams.set(userId, new Set());
  streams.get(userId).add(res);
  return () => {
    const set = streams.get(userId);
    if (!set) return;
    set.delete(res);
    if (!set.size) streams.delete(userId);
  };
}

function push(userId, event, data) {
  const set = streams.get(userId);
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) {
    try { res.write(payload); } catch { /* closed */ }
  }
}

async function pushUnread(userId) {
  if (!streams.has(userId)) return;
  push(userId, 'unread', { unread: await unreadCount(userId) });
}

function connectedCount() {
  let n = 0;
  for (const set of streams.values()) n += set.size;
  return n;
}

/**
 * @param {object} n
 * @param {string} n.type
 * @param {string} n.title
 * @param {string} [n.message]
 * @param {string} [n.level]        info | success | warning | danger
 * @param {string} [n.link]         page in DocuChain, e.g. /documents/<id>
 * @param {string} [n.docId]
 * @param {string} [n.actor]        username who did it (not notified about their own action)
 * @param {string[]} [n.permissions] notify accounts whose role has any of these
 * @param {string[]} [n.roles]      ...or one of these roles
 * @param {string[]} [n.usernames]  ...or these accounts
 * @param {string[]} [n.userIds]    ...or these account ids
 * @param {boolean} [n.everyone]    ...or every active account
 * @param {boolean} [n.confidential] only roles that may open confidential documents
 * @param {boolean} [n.notifyActor] also notify the person who did it
 * @param {boolean} [n.sendEmail]   also email people with a confirmed address
 */
async function notify(n) {
  try {
    const users = await User.findAll({ where: { isActive: true }, attributes: ['id', 'username', 'role', 'email', 'emailVerified'] });
    const recipients = users.filter(u => {
      const user = { role: roles.normalizeRole(u.role) };
      if (!n.notifyActor && n.actor && u.username === n.actor) return false;
      if (n.confidential && !roles.can(user, P.VIEW_CONFIDENTIAL)) return false;
      if (n.everyone) return true;
      if (n.permissions?.some(p => roles.can(user, p))) return true;
      if (n.roles?.includes(user.role)) return true;
      if (n.usernames?.includes(u.username)) return true;
      if (n.userIds?.includes(u.id)) return true;
      return false;
    });
    if (!recipients.length) return 0;

    const rows = await Notification.bulkCreate(recipients.map(u => ({
      userId: u.id,
      type: n.type,
      level: n.level || 'info',
      title: String(n.title).slice(0, 200),
      message: n.message || '',
      link: n.link || null,
      docId: n.docId || null,
      actor: n.actor || null,
    })));

    // Push to everyone who has DocuChain open right now
    for (const [i, u] of recipients.entries()) {
      if (!streams.has(u.id)) continue;
      push(u.id, 'notification', rows[i].get({ plain: true }));
      pushUnread(u.id).catch(() => {});
    }

    if (n.sendEmail) {
      const emailed = [];
      for (const [i, u] of recipients.entries()) {
        if (!u.email || !u.emailVerified) continue;
        const r = await email.sendNotificationEmail({ to: u.email, username: u.username, title: n.title, message: n.message || '', link: n.link });
        if (r.sent) emailed.push(rows[i].id);
      }
      if (emailed.length) await Notification.update({ emailed: true }, { where: { id: emailed } });
    }
    return rows.length;
  } catch (err) {
    console.error('[Notifications] Could not create notification:', err.message);
    return 0;
  }
}

/** Fire and forget (the caller does not wait for it). */
function notifyLater(n) {
  setImmediate(() => { notify(n); });
}

async function listFor(userId, { limit = 30, unreadOnly = false, before } = {}) {
  const where = { userId };
  if (unreadOnly) where.isRead = false;
  if (before) where.createdAt = { [Op.lt]: new Date(before) };
  const [items, unread] = await Promise.all([
    Notification.findAll({ where, order: [['createdAt', 'DESC']], limit: Math.min(Number(limit) || 30, 100) }),
    Notification.count({ where: { userId, isRead: false } }),
  ]);
  return { notifications: items, unread };
}

function unreadCount(userId) {
  return Notification.count({ where: { userId, isRead: false } });
}

async function markRead(userId, id, read = true) {
  const [n] = await Notification.update(
    read ? { isRead: true, readAt: new Date() } : { isRead: false, readAt: null },
    { where: { id, userId, isRead: !read } }
  );
  pushUnread(userId).catch(() => {});
  return n;
}

async function markAllRead(userId) {
  const [n] = await Notification.update({ isRead: true, readAt: new Date() }, { where: { userId, isRead: false } });
  pushUnread(userId).catch(() => {});
  return n;
}

/** Old read notifications are removed after KEEP_DAYS days. */
async function cleanup() {
  try {
    await Notification.destroy({ where: { isRead: true, createdAt: { [Op.lt]: new Date(Date.now() - KEEP_DAYS * 86400000) } } });
  } catch (err) {
    console.error('[Notifications] Cleanup failed:', err.message);
  }
}

module.exports = { notify, notifyLater, listFor, unreadCount, markRead, markAllRead, cleanup, addStream, push, connectedCount };
