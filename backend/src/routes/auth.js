'use strict';

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const User = require('../models/User');
const roles = require('../config/roles');
const verification = require('../services/verificationService');
const passwords = require('../services/passwordService');
const emailService = require('../services/emailService');
const activity = require('../services/activityService');
const { notifyLater } = require('../services/notificationService');
const { authenticate } = require('../middleware/auth');

function signIn(user) {
  const role = roles.normalizeRole(user.role);
  const token = jwt.sign(
    { id: user.id, username: user.username, role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );
  return {
    token,
    user: { id: user.id, username: user.username, role, mustChangePassword: !!user.mustChangePassword },
    role: roles.describe(role),
  };
}

// Email verification can be switched off (e.g. LAN demo without internet)
const verificationRequired = () => process.env.REQUIRE_EMAIL_VERIFICATION !== 'false';
const asUser = u => ({ id: u.id, username: u.username, role: u.role });

const emailConfirmedNote = user => notifyLater({ type: 'email', level: 'success', title: 'Your email address was confirmed', message: `DocuChain alerts can now be sent to ${user.email}.`, userIds: [user.id], notifyActor: true });

// ─── POST /api/auth/login ────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  try {
    const user = await User.findOne({ where: { username: String(username || '') } });
    const fail = (status, error, extra = {}, description) => {
      activity.log({ req, user: user ? asUser(user) : null, username: String(username || '').slice(0, 100) || 'unknown', action: 'login_failed', module: 'auth', description: description || `Sign-in failed: ${error}`, status: 'failed', targetId: user?.id });
      return res.status(status).json({ error, ...extra });
    };
    if (!user) return fail(401, 'Invalid credentials.', {}, `Sign-in failed: unknown username "${String(username || '').slice(0, 60)}".`);
    const match = await bcrypt.compare(String(password || ''), user.password);
    if (!match) return fail(401, 'Invalid credentials.', {}, 'Sign-in failed: wrong password.');

    // Correct password, but the email address was not confirmed yet
    if (verificationRequired() && user.needsEmailVerification()) {
      activity.log({ req, user: asUser(user), action: 'login_pending_email', module: 'auth', description: 'Signed in with the right password; waiting for email confirmation.', status: 'pending', targetId: user.id });
      return res.status(403).json({
        error: 'Please confirm your email address before signing in.',
        code: 'EMAIL_NOT_VERIFIED',
        maskedEmail: verification.maskEmail(user.email),
        pendingToken: verification.pendingToken(user),
        codeWaiting: !!user.emailVerifyCodeHash && new Date(user.emailVerifyExpires) > new Date(),
      });
    }
    if (!user.isActive) return fail(403, 'Account deactivated. Contact administrator.');
    if (user.mustChangePassword && user.tempPasswordExpires && new Date(user.tempPasswordExpires) < new Date()) {
      return fail(403, 'Your temporary password has expired. Ask the System Administrator for a new one, or use "Forgot password".', { code: 'TEMP_PASSWORD_EXPIRED' }, 'Sign-in refused: temporary password expired.');
    }

    user.lastLoginAt = new Date();
    await user.save();
    activity.log({ req, user: asUser(user), action: 'login', module: 'auth', description: user.mustChangePassword ? 'Signed in with a temporary password (must choose a new one).' : 'Signed in.', targetId: user.id });
    res.json(signIn(user));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/auth/logout ───────────────────────────────────────
router.post('/logout', authenticate, (req, res) => {
  activity.log({ req, action: 'logout', module: 'auth', description: 'Signed out.', targetId: req.user.id });
  res.json({ ok: true });
});

// ─── Email verification ──────────────────────────────────────────
// POST /api/auth/verify-email { pendingToken, code } → signs in when the code is right
router.post('/verify-email', async (req, res) => {
  const { pendingToken, code } = req.body || {};
  try {
    const user = await verification.userFromPending(pendingToken);
    if (!user) return res.status(400).json({ error: 'This sign-in has expired. Sign in again.' });
    const error = await verification.checkCode(user, code);
    if (error) {
      activity.log({ req, user: asUser(user), action: 'email_verification_failed', module: 'auth', description: `Email confirmation failed: ${error}`, status: 'failed', targetId: user.id });
      return res.status(400).json({ error });
    }
    activity.log({ req, user: asUser(user), action: 'email_verified', module: 'auth', description: `Confirmed the email address ${user.email} with the 6-digit code.`, targetId: user.id });
    emailConfirmedNote(user);
    if (!user.isActive) return res.status(403).json({ error: 'Email confirmed, but the account is deactivated. Contact the administrator.' });
    user.lastLoginAt = new Date();
    await user.save();
    activity.log({ req, user: asUser(user), action: 'login', module: 'auth', description: 'Signed in after confirming the email.', targetId: user.id });
    res.json({ message: 'Email confirmed.', ...signIn(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/verify-email/link { token } → the button in the email (no sign-in needed)
router.post('/verify-email/link', async (req, res) => {
  try {
    const { user, error } = await verification.checkToken((req.body || {}).token);
    if (error) return res.status(400).json({ error });
    activity.log({ req, user: asUser(user), action: 'email_verified', module: 'auth', description: `Confirmed the email address ${user.email} with the link in the email.`, targetId: user.id });
    emailConfirmedNote(user);
    res.json({ message: 'Email confirmed. You can now sign in.', username: user.username });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/resend-verification { pendingToken } → a new code by email
router.post('/resend-verification', async (req, res) => {
  try {
    const user = await verification.userFromPending((req.body || {}).pendingToken);
    if (!user) return res.status(400).json({ error: 'This sign-in has expired. Sign in again.' });
    if (user.emailVerified) return res.json({ message: 'This email is already confirmed. Sign in again.', alreadyVerified: true });
    const r = await verification.sendCode(user);
    if (r.wait) return res.status(429).json({ error: r.error });
    activity.log({ req, user: asUser(user), action: 'verification_code_sent', module: 'auth', description: r.sent ? `New verification code emailed to ${r.maskedEmail}.` : `New verification code could not be emailed: ${r.error}`, status: r.sent ? 'success' : 'failed', targetId: user.id });
    if (!r.sent) return res.status(503).json({ error: `${r.error} Ask the System Administrator for your code.` });
    res.json({ message: `A new code was sent to ${r.maskedEmail}.`, maskedEmail: r.maskedEmail });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Forgot password ─────────────────────────────────────────────
// POST /api/auth/forgot-password { email } — same answer whether or not the email exists
router.post('/forgot-password', async (req, res) => {
  const email = verification.normalizeEmail((req.body || {}).email);
  const generic = { message: 'If this email belongs to a DocuChain account, a link to reset the password was sent to it. Check your inbox and spam folder.' };
  if (!verification.isValidEmail(email)) return res.status(400).json({ error: 'Enter the email address of your account.' });
  try {
    const user = await User.findOne({ where: { email: { [Op.iLike]: email } } });
    if (!user || !user.isActive) {
      activity.log({ req, username: 'unknown', action: 'password_reset_requested', module: 'auth', description: `Password reset asked for ${verification.maskEmail(email)}: no active account uses this email.`, status: 'failed' });
      return res.json(generic);
    }
    const token = passwords.issueResetToken(user);
    await user.save();
    const r = await emailService.sendPasswordResetEmail({ to: user.email, username: user.username, token, minutes: passwords.RESET_MINUTES });
    activity.log({ req, user: asUser(user), action: 'password_reset_requested', module: 'auth', description: r.sent ? `Password reset link emailed to ${verification.maskEmail(user.email)}.` : `Password reset link could not be emailed: ${r.error}`, status: r.sent ? 'success' : 'failed', targetId: user.id });
    if (!r.sent && !emailService.isConfigured()) return res.status(503).json({ error: 'Email sending is not set up on this server yet, so the reset link could not be sent. Ask the System Administrator to reset your password.' });
    res.json(generic);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/reset-password/check { token } — is the link still valid?
router.post('/reset-password/check', async (req, res) => {
  const user = await findByResetToken((req.body || {}).token);
  if (!user) return res.status(400).json({ error: 'This reset link is not valid, was already used, or has expired. Ask for a new one.' });
  res.json({ username: user.username });
});

// POST /api/auth/reset-password { token, newPassword }
router.post('/reset-password', async (req, res) => {
  const { token, newPassword } = req.body || {};
  try {
    const user = await findByResetToken(token);
    if (!user) return res.status(400).json({ error: 'This reset link is not valid, was already used, or has expired. Ask for a new one.' });
    const weak = passwords.checkStrength(newPassword, user.username);
    if (weak) return res.status(400).json({ error: weak });
    user.password = newPassword;
    // One-time: the link stops working now; the email was proven by the link
    user.resetTokenHash = null;
    user.resetTokenExpires = null;
    user.mustChangePassword = false;
    user.tempPasswordExpires = null;
    if (user.email && !user.emailVerified) { user.emailVerified = true; user.emailVerifiedAt = new Date(); }
    await user.save();
    activity.log({ req, user: asUser(user), action: 'password_reset', module: 'auth', description: 'Chose a new password with the emailed reset link.', targetId: user.id });
    notifyLater({ type: 'account', level: 'warning', title: 'Your password was changed', message: 'Your password was reset with the link sent to your email. If this was not you, contact the System Administrator.', userIds: [user.id], notifyActor: true });
    res.json({ message: 'Your password was changed. You can now sign in with it.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function findByResetToken(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  const user = await User.findOne({ where: { resetTokenHash: verification.sha256(token) } });
  if (!user || !user.resetTokenExpires || new Date(user.resetTokenExpires) < new Date() || !user.isActive) return null;
  return user;
}

module.exports = router;
