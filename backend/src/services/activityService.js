'use strict';

/**
 * DocuChain — activity log (audit trail of user actions).
 * log() never throws, so a logging problem never stops the action itself.
 * Entries are written one at a time so each one can include the hash of the
 * entry before it.
 */

const crypto = require('crypto');
const { Op } = require('sequelize');
const ActivityLog = require('../models/ActivityLog');
const roles = require('../config/roles');

// Modules shown in the filter
const MODULES = {
  auth: 'Sign-in & Security',
  accounts: 'User Accounts',
  documents: 'Documents',
  records: 'Records Filing',
  verification: 'Document Checks',
  publishing: 'Public Website',
  integrity: 'Integrity Checks',
  system: 'System',
};

const FIELDS = ['userId', 'username', 'role', 'action', 'module', 'description', 'status', 'targetId', 'ip'];

function rowHash(row, prevHash) {
  const data = FIELDS.map(f => (row[f] === null || row[f] === undefined ? '' : String(row[f])));
  data.push(new Date(row.createdAt).toISOString(), prevHash || '');
  return crypto.createHash('sha256').update(data.join('|')).digest('hex');
}

let queue = Promise.resolve();

/**
 * @param {object} e
 * @param {object} [e.req]   express request (user and IP are taken from it)
 * @param {object} [e.user]  { id, username, role } when there is no signed-in request user
 * @param {string} e.action  e.g. login, logout, account_created, document_uploaded
 * @param {string} e.module  key of MODULES
 * @param {string} e.description
 * @param {string} [e.status] success | failed | pending | warning
 * @param {string} [e.targetId]
 */
function log(e) {
  const u = e.user || e.req?.user || {};
  const row = {
    userId: u.id || null,
    username: u.username || e.username || 'system',
    role: u.role ? roles.normalizeRole(u.role) : (e.role || null),
    action: e.action,
    module: e.module,
    description: String(e.description || '').slice(0, 2000),
    status: e.status || 'success',
    targetId: e.targetId ? String(e.targetId).slice(0, 100) : null,
    ip: e.req?.ip || null,
  };
  queue = queue.then(async () => {
    try {
      const last = await ActivityLog.findOne({ order: [['id', 'DESC']], attributes: ['hash'] });
      const createdAt = new Date();
      const prevHash = last?.hash || null;
      await ActivityLog.create({ ...row, createdAt, prevHash, hash: rowHash({ ...row, createdAt }, prevHash) });
    } catch (err) {
      console.error('[Activity Log] Could not write entry:', err.message);
    }
  });
  return queue;
}

async function list({ q, module, action, status, role, username, from, to, page = 1, limit = 50 } = {}) {
  const where = {};
  if (module) where.module = module;
  if (action) where.action = action;
  if (status) where.status = status;
  if (role) where.role = role;
  if (username) where.username = username;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt[Op.gte] = new Date(`${from}T00:00:00`);
    if (to) where.createdAt[Op.lte] = new Date(`${to}T23:59:59.999`);
  }
  if (q) {
    const like = `%${String(q).slice(0, 100)}%`;
    where[Op.or] = [
      { description: { [Op.iLike]: like } },
      { username: { [Op.iLike]: like } },
      { action: { [Op.iLike]: like } },
      { targetId: { [Op.iLike]: like } },
    ];
  }
  const size = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const pageNo = Math.max(Number(page) || 1, 1);
  const { rows, count } = await ActivityLog.findAndCountAll({
    where, order: [['id', 'DESC']], limit: size, offset: (pageNo - 1) * size,
  });
  return { logs: rows, total: count, page: pageNo, pages: Math.max(1, Math.ceil(count / size)) };
}

/** Distinct actions and usernames for the filter lists. */
async function filters() {
  const [actions, users] = await Promise.all([
    ActivityLog.findAll({ attributes: ['action'], group: ['action'], order: [['action', 'ASC']], raw: true }),
    ActivityLog.findAll({ attributes: ['username'], group: ['username'], order: [['username', 'ASC']], raw: true }),
  ]);
  return { modules: MODULES, actions: actions.map(a => a.action), usernames: users.map(u => u.username).filter(Boolean) };
}

/** Recompute the whole hash chain. Returns { ok, checked, brokenAt? }. */
async function verifyChain() {
  let prev = null;
  let checked = 0;
  let lastId = 0;
  for (;;) {
    const batch = await ActivityLog.findAll({ where: { id: { [Op.gt]: lastId } }, order: [['id', 'ASC']], limit: 1000, raw: true });
    if (!batch.length) break;
    for (const row of batch) {
      if ((row.prevHash || null) !== prev || rowHash(row, prev) !== row.hash) {
        return { ok: false, checked, brokenAt: row.id, at: row.createdAt, message: `Entry #${row.id} (${new Date(row.createdAt).toISOString()}) was changed, or an entry before it was removed.` };
      }
      prev = row.hash;
      checked++;
      lastId = row.id;
    }
  }
  return { ok: true, checked, message: `All ${checked} entries are unchanged.` };
}

module.exports = { log, list, filters, verifyChain, MODULES };
