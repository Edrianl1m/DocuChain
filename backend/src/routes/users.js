'use strict';

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { authenticate, requireAdmin } = require('../middleware/auth');
const roles = require('../config/roles');
const verification = require('../services/verificationService');
const emailService = require('../services/emailService');
const { notifyLater } = require('../services/notificationService');
const passwords = require('../services/passwordService');
const activity = require('../services/activityService');

// Email fields shown on screens (never the code or token hashes)
const emailInfo = u => ({
  email: u.email || null,
  emailVerified: !!u.email && !!u.emailVerified,
  emailVerifiedAt: u.email && u.emailVerified ? u.emailVerifiedAt : null,
  emailCodeWaiting: !!u.email && !u.emailVerified && !!u.emailVerifyCodeHash && new Date(u.emailVerifyExpires) > new Date(),
});

/** Check and normalise an email from a form. Returns { value } or { error }. */
async function readEmail(raw, exceptId) {
  const value = verification.normalizeEmail(raw);
  if (!value) return { value: null };
  if (!verification.isValidEmail(value)) return { error: 'Enter a valid email address, e.g. name@dnsc.edu.ph.' };
  const taken = await verification.emailTaken(value, exceptId);
  return taken ? { error: taken } : { value };
}

/** Message for the administrator after a code was (or could not be) sent. */
function codeMessage(username, r) {
  if (r.sent) return `A verification code was emailed to ${r.maskedEmail}. ${username} must confirm it before signing in.`;
  if (r.code) return `${r.error} Give ${username} this verification code: ${r.code} (valid for 24 hours).`;
  return r.error || 'The verification email could not be sent.';
}

// GET /api/users/roles — the ToR-based roles and what each may do
router.get('/roles', authenticate, (req, res) => {
  res.json({ roles: roles.ROLE_KEYS.map(roles.describe) });
});

// GET /api/users/me — the signed-in account with its role, permissions and email status
router.get('/me', authenticate, async (req, res) => {
  try {
    const account = await User.findByPk(req.user.id);
    res.json({
      user: { id: req.user.id, username: req.user.username, role: req.user.role, mustChangePassword: !!account.mustChangePassword, ...emailInfo(account) },
      role: roles.describe(req.user.role),
      emailEnabled: emailService.isConfigured(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/me/email { email, currentPassword } — add or change your own email; a code is sent to it
router.patch('/me/email', authenticate, async (req, res) => {
  const { currentPassword } = req.body || {};
  try {
    const user = await User.findByPk(req.user.id);
    if (!currentPassword || !(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ error: 'Your current password is not correct.' });
    }
    const { value, error } = await readEmail(req.body?.email, user.id);
    if (error) return res.status(400).json({ error });
    if (!value) return res.status(400).json({ error: 'Enter your email address.' });
    if (value === user.email && user.emailVerified) return res.json({ message: 'This email is already confirmed.', user: emailInfo(user) });
    // Without email sending, only the administrator can see codes; others would be locked out
    const isAdmin = roles.can(req.user, roles.P.USERS);
    if (!emailService.isConfigured() && !isAdmin) {
      return res.status(503).json({ error: 'Email sending is not set up on this server yet. Ask the System Administrator to add your email in User Accounts.' });
    }
    user.email = value;
    user.emailVerified = false;
    user.emailVerifiedAt = null;
    await user.save();
    const r = await verification.sendCode(user, { force: true, revealCode: isAdmin });
    activity.log({ req, action: 'email_changed', module: 'auth', description: `Set their email to ${value}; verification code ${r.sent ? 'emailed' : 'not emailed'}.`, status: r.sent ? 'success' : 'warning', targetId: user.id });
    res.json({
      message: r.sent ? `A 6-digit code was sent to ${r.maskedEmail}. Type it below to confirm.` : (r.code ? `${r.error} Your code is ${r.code}. Type it below to confirm.` : `${r.error} Ask the System Administrator for your code.`),
      emailSent: r.sent,
      user: emailInfo(user),
    });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ error: 'Another account already uses this email address.' });
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users/me/email/send-code — a new code for your own email
router.post('/me/email/send-code', authenticate, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user.email) return res.status(400).json({ error: 'Add your email address first.' });
    if (user.emailVerified) return res.json({ message: 'Your email is already confirmed.', user: emailInfo(user) });
    const r = await verification.sendCode(user, { revealCode: roles.can(req.user, roles.P.USERS) });
    if (r.wait) return res.status(429).json({ error: r.error });
    res.json({
      message: r.sent ? `A new code was sent to ${r.maskedEmail}.` : (r.code ? `${r.error} Your code is ${r.code}.` : `${r.error} Ask the System Administrator for your code.`),
      emailSent: r.sent,
      user: emailInfo(user),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users/me/email/verify { code }
router.post('/me/email/verify', authenticate, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    const error = await verification.checkCode(user, (req.body || {}).code);
    if (error) {
      activity.log({ req, action: 'email_verification_failed', module: 'auth', description: `Email confirmation failed: ${error}`, status: 'failed', targetId: user.id });
      return res.status(400).json({ error });
    }
    activity.log({ req, action: 'email_verified', module: 'auth', description: `Confirmed the email address ${user.email}.`, targetId: user.id });
    notifyLater({ type: 'email', level: 'success', title: 'Your email address was confirmed', message: `DocuChain alerts can now be sent to ${user.email}.`, userIds: [user.id], notifyActor: true });
    res.json({ message: 'Email confirmed.', user: emailInfo(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/users — admin only
router.get('/', authenticate, requireAdmin, async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: ['id', 'username', 'role', 'isActive', 'createdAt', 'lastLoginAt', 'mustChangePassword', 'tempPasswordExpires', 'email', 'emailVerified', 'emailVerifiedAt', 'emailVerifyCodeHash', 'emailVerifyExpires'],
      order: [['createdAt', 'ASC']],
    });
    res.json({
      users: users.map(u => ({ id: u.id, username: u.username, role: u.role, isActive: u.isActive, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, mustChangePassword: u.mustChangePassword, tempPasswordExpires: u.tempPasswordExpires, ...emailInfo(u) })),
      emailEnabled: emailService.isConfigured(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users — admin only
router.post('/', authenticate, requireAdmin, async (req, res) => {
  // The password is made by DocuChain and emailed; the person must change it at first sign-in
  const { username, role } = req.body || {};
  if (!username) return res.status(400).json({ error: 'Enter a username.' });
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(String(username))) return res.status(400).json({ error: 'Use 3-40 letters, numbers, dots, dashes or underscores for the username.' });
  if (!req.body.email) return res.status(400).json({ error: 'Enter the email address of this person. The temporary password and verification code are sent there.' });
  if (!roles.ROLES[role]) return res.status(400).json({ error: `Choose a role: ${roles.ROLE_KEYS.join(', ')}.` });
  try {
    const conflict = await User.uniqueRoleConflict(role);
    if (conflict) return res.status(409).json({ error: conflict });
    const { value: email, error: emailError } = await readEmail(req.body.email);
    if (emailError) return res.status(400).json({ error: emailError });
    const user = User.build({ username, role, email, emailVerified: false });
    const tempPassword = passwords.setTempPassword(user);
    await user.save();
    const { code, token } = await verification.issueCode(user);
    const mail = await emailService.sendWelcomeEmail({
      to: email, username: user.username, roleLabel: roles.describe(role).label,
      tempPassword, expiresAt: user.tempPasswordExpires, code, token,
    });
    activity.log({ req, action: 'account_created', module: 'accounts', description: `Created the account "${user.username}" (${roles.describe(role).label}, ${email}). Temporary password and verification code ${mail.sent ? 'emailed' : `NOT emailed (${mail.error})`}.`, status: mail.sent ? 'success' : 'warning', targetId: user.id });
    notifyLater({ type: 'account', level: 'info', title: 'Welcome to DocuChain', message: `Your account was created by ${req.user.username}. Your role: ${roles.describe(role).label}.`, link: '/', userIds: [user.id] });
    notifyLater({ type: 'account', title: `New account: ${user.username}`, message: `${req.user.username} created the account "${user.username}" (${roles.describe(role).label}). Waiting for email confirmation and first sign-in.`, link: '/users', permissions: [roles.P.USERS], actor: req.user.username });
    const hours = passwords.TEMP_PASSWORD_HOURS;
    res.status(201).json({
      message: mail.sent
        ? `User "${user.username}" was created. The temporary password and verification code were emailed to ${verification.maskEmail(email)} (valid for ${hours} hours).`
        : `User "${user.username}" was created, but the email could not be sent (${mail.error}) Give the person these details: temporary password ${tempPassword}, verification code ${code}.`,
      user: { id: user.id, username: user.username, role: user.role, ...emailInfo(user) },
      emailSent: mail.sent,
      ...(mail.sent ? {} : { tempPassword, code }),
    });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ error: 'Username or email already exists.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/:id/role — change an account's role
router.patch('/:id/role', authenticate, requireAdmin, async (req, res) => {
  const { role } = req.body || {};
  if (!roles.ROLES[role]) return res.status(400).json({ error: `Choose a role: ${roles.ROLE_KEYS.join(', ')}.` });
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.id === req.user.id && role !== 'admin') return res.status(400).json({ error: 'You cannot remove your own administrator role.' });
    const conflict = user.isActive ? await User.uniqueRoleConflict(role, user.id) : null;
    if (conflict) return res.status(409).json({ error: conflict });
    const oldRole = user.role;
    user.role = role;
    await user.save();
    activity.log({ req, action: 'role_changed', module: 'accounts', description: `Changed the role of "${user.username}" from ${roles.describe(oldRole).label} to ${roles.describe(role).label}.`, targetId: user.id });
    notifyLater({ type: 'account', level: 'warning', title: 'Your role was changed', message: `${req.user.username} changed your role from ${roles.describe(oldRole).label} to ${roles.describe(role).label}. Your menu now follows the new role.`, link: '/', userIds: [user.id] });
    res.json({ message: `${user.username} is now ${roles.describe(role).label}.`, user: { id: user.id, username: user.username, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/:id/toggle — activate/deactivate
router.patch('/:id/toggle', authenticate, requireAdmin, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.username === req.user.username) return res.status(400).json({ error: 'Cannot deactivate your own account.' });
    if (!user.isActive) {
      const conflict = await User.uniqueRoleConflict(user.role, user.id);
      if (conflict) return res.status(409).json({ error: conflict });
    }
    user.isActive = !user.isActive;
    await user.save();
    activity.log({ req, action: user.isActive ? 'account_activated' : 'account_deactivated', module: 'accounts', description: `${user.isActive ? 'Activated' : 'Deactivated'} the account "${user.username}".`, targetId: user.id });
    res.json({ message: `User ${user.isActive ? 'activated' : 'deactivated'}.`, isActive: user.isActive });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/me/password — any logged-in user can change their own password
router.patch('/me/password', authenticate, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new password are required.' });
  }
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const weak = passwords.checkStrength(newPassword, user.username);
    if (weak) return res.status(400).json({ error: weak });
    const match = await bcrypt.compare(currentPassword, user.password);
    if (!match) {
      activity.log({ req, action: 'password_change_failed', module: 'auth', description: 'Password change failed: current password was wrong.', status: 'failed', targetId: user.id });
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    if (await bcrypt.compare(newPassword, user.password)) return res.status(400).json({ error: 'Choose a password different from the current one.' });
    const wasTemporary = user.mustChangePassword;
    user.password = newPassword;
    // The temporary password stops working now
    user.mustChangePassword = false;
    user.tempPasswordExpires = null;
    user.resetTokenHash = null;
    user.resetTokenExpires = null;
    await user.save();
    activity.log({ req, action: wasTemporary ? 'temporary_password_replaced' : 'password_changed', module: 'auth', description: wasTemporary ? 'Replaced the temporary password with their own password (first sign-in).' : 'Changed their password.', targetId: user.id });
    res.json({ message: 'Password changed successfully.', mustChangePassword: false });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/:id/password — reset password
router.patch('/:id/password', authenticate, requireAdmin, async (req, res) => {
  // A new temporary password is made and emailed; the person must change it at next sign-in
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.id === req.user.id) return res.status(400).json({ error: 'Use "Change Password" for your own account.' });
    const tempPassword = passwords.setTempPassword(user);
    await user.save();
    const mail = user.email
      ? await emailService.sendTempPasswordEmail({ to: user.email, username: user.username, tempPassword, expiresAt: user.tempPasswordExpires })
      : { sent: false, error: 'This account has no email address.' };
    activity.log({ req, action: 'password_reset_by_admin', module: 'accounts', description: `Reset the password of "${user.username}"; temporary password ${mail.sent ? 'emailed' : `NOT emailed (${mail.error})`}.`, status: mail.sent ? 'success' : 'warning', targetId: user.id });
    notifyLater({ type: 'account', level: 'warning', title: 'Your password was reset', message: `${req.user.username} reset your password. Use the temporary password sent to your email; you will be asked to choose a new one.`, userIds: [user.id] });
    res.json({
      message: mail.sent
        ? `A temporary password was emailed to ${verification.maskEmail(user.email)}. ${user.username} must change it at the next sign-in.`
        : `${mail.error} Give ${user.username} this temporary password: ${tempPassword} (they must change it at the next sign-in).`,
      emailSent: mail.sent,
      ...(mail.sent ? {} : { tempPassword }),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/:id/email { email } — set or change an account's email (admin); it must be confirmed again
router.patch('/:id/email', authenticate, requireAdmin, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const { value, error } = await readEmail((req.body || {}).email, user.id);
    if (error) return res.status(400).json({ error });
    if (!value) return res.status(400).json({ error: 'Enter an email address.' });
    if (value === user.email) return res.json({ message: 'No change.', user: emailInfo(user) });
    user.email = value;
    // Your own new email still needs a code; another person's too
    user.emailVerified = false;
    user.emailVerifiedAt = null;
    await user.save();
    const r = await verification.sendCode(user, { revealCode: true, force: true });
    activity.log({ req, action: 'email_changed', module: 'accounts', description: `Changed the email of "${user.username}" to ${value}; verification code ${r.sent ? 'emailed' : 'not emailed'}.`, status: r.sent ? 'success' : 'warning', targetId: user.id });
    res.json({ message: `Email of ${user.username} changed. ${codeMessage(user.username, r)}`, user: emailInfo(user), verification: { sent: r.sent, code: r.code || null } });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ error: 'Another account already uses this email address.' });
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users/:id/send-code — send a new verification code (admin)
router.post('/:id/send-code', authenticate, requireAdmin, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (!user.email) return res.status(400).json({ error: 'This account has no email address yet.' });
    if (user.emailVerified) return res.json({ message: `${user.username} already confirmed ${user.email}.` });
    const r = await verification.sendCode(user, { revealCode: true, force: true });
    activity.log({ req, action: 'verification_code_sent', module: 'accounts', description: `Sent a new verification code to "${user.username}" (${r.sent ? 'emailed' : 'not emailed'}).`, status: r.sent ? 'success' : 'warning', targetId: user.id });
    res.json({ message: codeMessage(user.username, r), verification: { sent: r.sent, code: r.code || null } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/users/:id
router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.username === req.user.username) return res.status(400).json({ error: 'Cannot delete your own account.' });
    await user.destroy();
    activity.log({ req, action: 'account_deleted', module: 'accounts', description: `Deleted the account "${user.username}" (${roles.describe(user.role).label}).`, targetId: user.id });
    await require('../models/Notification').destroy({ where: { userId: user.id } }).catch(() => {});
    res.json({ message: 'User deleted.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


module.exports = router;