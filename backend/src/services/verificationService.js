'use strict';

/**
 * DocuChain — email verification.
 * A new code is a random 6-digit number plus a random link token; only their
 * SHA-256 hashes are saved on the account. Both expire after 24 hours, and a
 * code allows 5 wrong tries before a new one must be sent.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const User = require('../models/User');
const email = require('./emailService');

const EXPIRES_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_WAIT_MS = 60 * 1000;

const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeEmail(value) {
  const v = String(value || '').trim().toLowerCase();
  return v || null;
}

function isValidEmail(value) {
  return !!value && value.length <= 255 && EMAIL_RE.test(value);
}

/** j***@gmail.com */
function maskEmail(value) {
  if (!value) return '';
  const [name, domain] = value.split('@');
  return `${name.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(name.length - 1, 6)))}@${domain}`;
}

/** Error message if another account already uses this email, else null. */
async function emailTaken(value, exceptId = null) {
  if (!value) return null;
  const where = { email: { [Op.iLike]: value } };
  if (exceptId) where.id = { [Op.ne]: exceptId };
  const other = await User.findOne({ where, attributes: ['id', 'username'] });
  return other ? 'Another account already uses this email address.' : null;
}

/** Make and save a new code + link token (returns them; only hashes are stored). */
async function issueCode(user) {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const token = crypto.randomBytes(32).toString('hex');
  user.emailVerifyCodeHash = sha256(`${user.id}:${code}`);
  user.emailVerifyTokenHash = sha256(token);
  user.emailVerifyExpires = new Date(Date.now() + EXPIRES_MS);
  user.emailVerifyAttempts = 0;
  await user.save();
  return { code, token };
}

/**
 * Make a new code for the account and email it.
 * Returns { sent, maskedEmail, error?, code? }. `code` is only included when the
 * email could not be sent and `revealCode` is true (the administrator's screen,
 * so a demo without email still works).
 */
async function sendCode(user, { revealCode = false, force = false } = {}) {
  if (!user.email) return { sent: false, error: 'This account has no email address.' };
  const lastSent = user.emailVerifyExpires ? new Date(user.emailVerifyExpires).getTime() - EXPIRES_MS : 0;
  if (!force && user.emailVerifyCodeHash && Date.now() - lastSent < RESEND_WAIT_MS) {
    return { sent: false, wait: true, maskedEmail: maskEmail(user.email), error: 'A code was sent less than a minute ago. Check your inbox (and the spam folder), or try again in a minute.' };
  }
  const { code, token } = await issueCode(user);

  const result = await email.sendVerificationEmail({ to: user.email, username: user.username, code, token });
  const out = { sent: result.sent, maskedEmail: maskEmail(user.email) };
  if (!result.sent) {
    out.error = result.error;
    if (revealCode) out.code = code;
  }
  return out;
}

function markVerified(user) {
  user.emailVerified = true;
  user.emailVerifiedAt = new Date();
  user.emailVerifyCodeHash = null;
  user.emailVerifyTokenHash = null;
  user.emailVerifyExpires = null;
  user.emailVerifyAttempts = 0;
  return user.save();
}

/** Check a typed 6-digit code. Returns null when verified, else an error message. */
async function checkCode(user, code) {
  if (user.emailVerified) return null;
  if (!user.emailVerifyCodeHash || !user.emailVerifyExpires) return 'No code is waiting. Click "Send a new code".';
  if (new Date(user.emailVerifyExpires) < new Date()) return 'This code has expired. Click "Send a new code".';
  if (user.emailVerifyAttempts >= MAX_ATTEMPTS) return 'Too many wrong codes. Click "Send a new code".';
  const clean = String(code || '').replace(/\D/g, '');
  const a = Buffer.from(sha256(`${user.id}:${clean}`));
  const b = Buffer.from(user.emailVerifyCodeHash);
  if (clean.length !== 6 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    user.emailVerifyAttempts += 1;
    await user.save();
    const left = MAX_ATTEMPTS - user.emailVerifyAttempts;
    return left > 0 ? `That code is not correct. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Click "Send a new code".';
  }
  await markVerified(user);
  return null;
}

/** The link in the email. Returns { user } or { error }. */
async function checkToken(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return { error: 'This link is not valid.' };
  const user = await User.findOne({ where: { emailVerifyTokenHash: sha256(token) } });
  if (!user) return { error: 'This link is not valid or was already used. Sign in to get a new code.' };
  if (new Date(user.emailVerifyExpires) < new Date()) return { error: 'This link has expired. Sign in to get a new code.' };
  await markVerified(user);
  return { user };
}

// A short-lived pass given when sign-in stops at "confirm your email": it lets
// that person ask for a new code and type it, and nothing else.
function pendingToken(user) {
  return jwt.sign({ id: user.id, purpose: 'verify-email' }, process.env.JWT_SECRET, { expiresIn: '30m' });
}

async function userFromPending(token) {
  try {
    const p = jwt.verify(token, process.env.JWT_SECRET);
    if (p.purpose !== 'verify-email') return null;
    return await User.findByPk(p.id);
  } catch {
    return null;
  }
}

module.exports = {
  normalizeEmail, isValidEmail, maskEmail, emailTaken, sha256,
  issueCode, sendCode, checkCode, checkToken, pendingToken, userFromPending,
};
