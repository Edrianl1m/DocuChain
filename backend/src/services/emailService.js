'use strict';

/**
 * DocuChain — outgoing email (verification codes and integrity alerts).
 *
 * Set these in backend/.env (or the server's .env for Docker):
 *   SMTP_HOST=smtp.gmail.com  SMTP_PORT=587  SMTP_SECURE=false
 *   SMTP_USER=you@gmail.com   SMTP_PASS=<Gmail app password>
 *   MAIL_FROM="DocuChain <you@gmail.com>"
 *   APP_URL=https://your-domain   (used in links; falls back to FRONTEND_URL)
 *
 * When SMTP is not set up, nothing is sent: the message is written to the
 * server log instead, and callers get { sent: false } so the screen can say so.
 */

let transporter = null;
let nodemailer = null;
try { nodemailer = require('nodemailer'); } catch { /* not installed: log only */ }

function isConfigured() {
  return !!(nodemailer && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transporter;
}

function appUrl() {
  return (process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const path = require('path');
const LOGO_PATH = path.join(__dirname, '../assets/email-logo.png');
const BRAND = { green: '#087b4c', dark: '#075a39', pearl: '#f6f8f4', text: '#1f2a24', muted: '#5b6d63' };

/**
 * Branded, responsive HTML email: DocuChain logo (embedded, so it shows
 * even when images from links are blocked), system name, DNSC green.
 * @param {string} title
 * @param {string[]} paragraphs  HTML (escape user text first)
 * @param {{label:string,url:string}} [button]
 */
function layout(title, paragraphs, button) {
  const body = paragraphs.map(p => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${BRAND.text}">${p}</p>`).join('');
  const btn = button
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0"><tr><td style="border-radius:8px;background:${BRAND.green}">
        <a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px">${escapeHtml(button.label)}</a>
      </td></tr></table>
      <p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:${BRAND.muted}">If the button does not work, copy this address into your browser:<br><span style="word-break:break-all;color:${BRAND.green}">${escapeHtml(button.url)}</span></p>`
    : '';
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.pearl}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${BRAND.pearl};padding:24px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dfe8e2;font-family:Arial,Helvetica,sans-serif">
    <tr><td style="background:${BRAND.green};padding:18px 24px">
      <table role="presentation" cellspacing="0" cellpadding="0"><tr>
        <td style="background:#ffffff;border-radius:10px;padding:6px"><img src="cid:docuchain-logo" width="44" height="43" alt="DocuChain" style="display:block;border:0"></td>
        <td style="padding-left:12px;color:#ffffff">
          <div style="font-size:19px;font-weight:bold;line-height:1.1">DocuChain</div>
          <div style="font-size:12px;opacity:.9">DNSC Board of Trustees Records System</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:28px 24px 8px">
      <h1 style="font-size:21px;margin:0 0 18px;color:${BRAND.dark}">${escapeHtml(title)}</h1>
      ${body}${btn}
    </td></tr>
    <tr><td style="padding:16px 24px 22px;border-top:1px solid #e6eee9;font-size:12px;line-height:1.5;color:#7a8a81">
      This message was sent automatically by DocuChain, Davao del Norte State College. Please do not reply.<br>
      If you did not expect it, you can ignore it or tell the System Administrator.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const codeBox = code => `<span style="display:inline-block;font-size:30px;letter-spacing:.35em;font-weight:bold;color:${BRAND.dark};background:#eaf5ef;border:1px dashed ${BRAND.green};padding:10px 18px;border-radius:8px">${escapeHtml(code)}</span>`;

/**
 * Send one email. Never throws: returns { sent, error? }.
 * @param {{to:string, subject:string, text:string, html?:string}} msg
 */
async function sendMail({ to, subject, text, html }) {
  if (!to) return { sent: false, error: 'No email address.' };
  if (!isConfigured()) {
    console.log(`[Email] SMTP is not set up; not sent. To: ${to} | ${subject}\n${text}`);
    return { sent: false, error: 'Email is not set up on this server.' };
  }
  try {
    await getTransporter().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to,
      subject,
      text,
      html,
      attachments: html ? [{ filename: 'docuchain-logo.png', path: LOGO_PATH, cid: 'docuchain-logo' }] : [],
    });
    console.log(`[Email] Sent "${subject}" to ${to}`);
    return { sent: true };
  } catch (err) {
    console.error(`[Email] Could not send "${subject}" to ${to}:`, err.message);
    return { sent: false, error: 'The email could not be sent. Check the email settings on the server.' };
  }
}

/** The verification email: a 6-digit code and a one-click link. */
function sendVerificationEmail({ to, username, code, token }) {
  const link = `${appUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  const subject = `DocuChain: your verification code is ${code}`;
  const text = [
    `Hello ${username},`,
    '',
    'Please confirm that this email address belongs to your DocuChain account.',
    `Your verification code: ${code}`,
    `Or open this link: ${link}`,
    '',
    'The code and link expire in 24 hours. If you did not expect this email, ignore it.',
  ].join('\n');
  const html = layout('Confirm your email address', [
    `Hello <strong>${escapeHtml(username)}</strong>,`,
    'Please confirm that this email address belongs to your DocuChain account.',
    '<strong>Step 1.</strong> Go to the DocuChain sign-in page and sign in with your username and password.',
    '<strong>Step 2.</strong> When asked, type this 6-digit code:',
    codeBox(code),
    'Or simply click the button below. The code and the button expire in <strong>24 hours</strong> and can be used once.',
  ], { label: 'Confirm my email', url: link });
  return sendMail({ to, subject, text, html });
}

/** New account made by the administrator: temporary password + verification code. */
function sendWelcomeEmail({ to, username, roleLabel, tempPassword, expiresAt, code, token }) {
  const link = `${appUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  const signIn = `${appUrl()}/login`;
  const until = new Date(expiresAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  const subject = 'DocuChain: your new account and temporary password';
  const text = [
    `Hello ${username},`,
    '',
    `A DocuChain account was created for you (role: ${roleLabel}).`,
    `Username: ${username}`,
    `Temporary password: ${tempPassword}`,
    `Email verification code: ${code}`,
    '',
    `1. Confirm your email: ${link} (or type the code when you sign in)`,
    `2. Sign in at ${signIn}`,
    '3. You will be asked to choose your own password before you can use DocuChain.',
    '',
    `The temporary password expires on ${until} (Philippine time) and stops working once you change it.`,
  ].join('\n');
  const html = layout('Your DocuChain account is ready', [
    `Hello <strong>${escapeHtml(username)}</strong>,`,
    `The System Administrator created a DocuChain account for you. Your role: <strong>${escapeHtml(roleLabel)}</strong>.`,
    `<table role="presentation" cellspacing="0" cellpadding="0" style="background:#f3f7f5;border-radius:8px;padding:12px 16px;font-size:15px">
      <tr><td style="padding:4px 16px 4px 0;color:${BRAND.muted}">Username</td><td style="padding:4px 0;font-family:Consolas,monospace;font-weight:bold">${escapeHtml(username)}</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:${BRAND.muted}">Temporary password</td><td style="padding:4px 0;font-family:Consolas,monospace;font-weight:bold">${escapeHtml(tempPassword)}</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:${BRAND.muted}">Verification code</td><td style="padding:4px 0;font-family:Consolas,monospace;font-weight:bold">${escapeHtml(code)}</td></tr>
    </table>`,
    '<strong>Step 1.</strong> Click <em>Confirm my email</em> below (or type the code when you sign in).',
    `<strong>Step 2.</strong> Sign in at <a href="${escapeHtml(signIn)}" style="color:${BRAND.green}">${escapeHtml(signIn)}</a> with the username and temporary password.`,
    '<strong>Step 3.</strong> Choose your own password. DocuChain opens only after this step.',
    `The temporary password expires on <strong>${escapeHtml(until)}</strong> (Philippine time) and stops working once you change it.`,
  ], { label: 'Confirm my email', url: link });
  return sendMail({ to, subject, text, html });
}

/** A new temporary password (administrator reset). */
function sendTempPasswordEmail({ to, username, tempPassword, expiresAt }) {
  const signIn = `${appUrl()}/login`;
  const until = new Date(expiresAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  const text = `Hello ${username},\n\nThe System Administrator reset your DocuChain password.\nTemporary password: ${tempPassword}\nSign in at ${signIn} and choose a new password. It expires on ${until} (Philippine time).`;
  const html = layout('Your password was reset', [
    `Hello <strong>${escapeHtml(username)}</strong>,`,
    'The System Administrator reset your DocuChain password. Use this temporary password to sign in:',
    codeBox(tempPassword),
    `You will be asked to choose a new password right away. The temporary password expires on <strong>${escapeHtml(until)}</strong> (Philippine time).`,
  ], { label: 'Sign in to DocuChain', url: signIn });
  return sendMail({ to, subject: 'DocuChain: your temporary password', text, html });
}

/** Forgot password: one-time reset link. */
function sendPasswordResetEmail({ to, username, token, minutes }) {
  const link = `${appUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  const text = `Hello ${username},\n\nSomeone (hopefully you) asked to reset your DocuChain password.\nOpen this link to choose a new password: ${link}\nThe link works once and expires in ${minutes} minutes. If you did not ask for this, ignore this email; your password stays the same.`;
  const html = layout('Reset your password', [
    `Hello <strong>${escapeHtml(username)}</strong>,`,
    'We received a request to reset the password of your DocuChain account. Click the button to choose a new password.',
    `The link can be used <strong>once</strong> and expires in <strong>${minutes} minutes</strong>.`,
    'If you did not ask for this, ignore this email. Your password stays the same.',
  ], { label: 'Choose a new password', url: link });
  return sendMail({ to, subject: 'DocuChain: reset your password', text, html });
}

/** A notification copied to email (used for integrity alerts). */
function sendNotificationEmail({ to, username, title, message, link }) {
  const url = link ? `${appUrl()}${link.startsWith('/') ? link : `/${link}`}` : appUrl();
  const text = `Hello ${username},\n\n${title}\n${message}\n\nOpen DocuChain: ${url}`;
  const html = layout(title, [`Hello <strong>${escapeHtml(username)}</strong>,`, escapeHtml(message)], { label: 'Open in DocuChain', url });
  return sendMail({ to, subject: `DocuChain: ${title}`, text, html });
}

module.exports = {
  isConfigured, sendMail, appUrl,
  sendVerificationEmail, sendWelcomeEmail, sendTempPasswordEmail, sendPasswordResetEmail, sendNotificationEmail,
};
