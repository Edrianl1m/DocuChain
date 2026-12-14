'use strict';

/**
 * DocuChain — temporary passwords and "Forgot password" reset links.
 */

const crypto = require('crypto');
const { sha256 } = require('./verificationService');

const TEMP_PASSWORD_HOURS = Number(process.env.TEMP_PASSWORD_HOURS || 72);
const RESET_MINUTES = Number(process.env.RESET_LINK_MINUTES || 30);
const MIN_LENGTH = 8;

// No look-alike characters (0/O, 1/l/I)
const SETS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%*?'];

/** Random 12-character password with upper, lower, digit and symbol. */
function generateTempPassword(length = 12) {
  const all = SETS.join('');
  const chars = SETS.map(set => set[crypto.randomInt(set.length)]);
  while (chars.length < length) chars.push(all[crypto.randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** Give the account a new temporary password (must be changed at first sign-in). */
function setTempPassword(user) {
  const tempPassword = generateTempPassword();
  user.password = tempPassword;
  user.mustChangePassword = true;
  user.tempPasswordExpires = new Date(Date.now() + TEMP_PASSWORD_HOURS * 3600 * 1000);
  return tempPassword;
}

/** null when the new password is acceptable, else the reason. */
function checkStrength(password, username) {
  const p = String(password || '');
  if (p.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Use both letters and numbers.';
  if (username && p.toLowerCase().includes(String(username).toLowerCase())) return 'Do not use your username in the password.';
  return null;
}

/** New one-time reset token for the account (only its hash is saved). */
function issueResetToken(user) {
  const token = crypto.randomBytes(32).toString('hex');
  user.resetTokenHash = sha256(token);
  user.resetTokenExpires = new Date(Date.now() + RESET_MINUTES * 60 * 1000);
  return token;
}

module.exports = { generateTempPassword, setTempPassword, checkStrength, issueResetToken, TEMP_PASSWORD_HOURS, RESET_MINUTES, MIN_LENGTH };
