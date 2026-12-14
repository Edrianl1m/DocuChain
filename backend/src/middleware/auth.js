'use strict';

const jwt = require('jsonwebtoken');
const roles = require('../config/roles');

// Loaded lazily so this file can be required before the database is set up
let User;
function userModel() {
  if (!User) User = require('../models/User');
  return User;
}

/**
 * Checks the token, then reads the account from the database so a role
 * change or a deactivation takes effect at once (not when the token expires).
 * Tokens issued with the old "user" role map to the role that replaced it.
 */
// What a person with a temporary password may still do
const PASSWORD_CHANGE_ALLOWED = ['/api/users/me', '/api/users/me/password', '/api/auth/logout'];

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const token = authHeader.split(' ')[1];
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
  try {
    const account = payload.id ? await userModel().findByPk(payload.id, { attributes: ['id', 'username', 'role', 'isActive', 'mustChangePassword'] }) : null;
    if (!account) return res.status(401).json({ error: 'Account not found. Sign in again.' });
    if (!account.isActive) return res.status(403).json({ error: 'Account deactivated. Contact administrator.' });
    req.user = { id: account.id, username: account.username, role: roles.normalizeRole(account.role), mustChangePassword: !!account.mustChangePassword };
    // Temporary password: nothing else works until the person chooses their own
    if (account.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.some(p => req.originalUrl.split('?')[0] === p)) {
      return res.status(403).json({ error: 'Choose a new password first.', code: 'PASSWORD_CHANGE_REQUIRED' });
    }
    next();
  } catch (err) {
    console.error('[Auth] Could not load account:', err.message);
    res.status(500).json({ error: 'Could not check your account. Try again.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

/** Allow the request when the user's role has any of the given permissions. */
function requirePermission(...permissions) {
  return (req, res, next) => {
    if (permissions.some(p => roles.can(req.user, p))) return next();
    const label = roles.describe(req.user?.role).label;
    res.status(403).json({ error: `Your role (${label}) is not allowed to do this.` });
  };
}

module.exports = { authenticate, requireAdmin, requirePermission };
