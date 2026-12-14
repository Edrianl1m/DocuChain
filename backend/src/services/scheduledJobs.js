'use strict';

/**
 * DocuChain — scheduled background jobs (cron), Philippine time.
 *
 *   DAILY_REPORT_CRON   (default "0 7 * * *",  7:00 AM daily)  integrity + activity summary
 *                       → Activity Log roles (Administrator, President, Board Secretary, Auditor)
 *   REMINDER_CRON       (default "0 * * * *",  every hour)      temporary passwords about to
 *                       expire / not yet confirmed emails → the System Administrator; the person
 *                       with the temporary password is reminded too
 *   CLEANUP_CRON        (default "30 2 * * *", 2:30 AM daily)   remove read notifications older than 90 days
 *
 * The automatic integrity check of all files runs separately (INTEGRITY_SCAN_INTERVAL_MINUTES).
 * Set any *_CRON to "off" to turn that job off.
 */

const cron = require('node-cron');
const { Op } = require('sequelize');
const User = require('../models/User');
const IntegrityLog = require('../models/IntegrityLog');
const ActivityLog = require('../models/ActivityLog');
const notifications = require('./notificationService');
const activity = require('./activityService');
const roles = require('../config/roles');

const TZ = process.env.CRON_TIMEZONE || 'Asia/Manila';
const DAY = 24 * 60 * 60 * 1000;

async function dailyReport() {
  const since = new Date(Date.now() - DAY);
  const [checks, failed, actions, failedLogins, uploads] = await Promise.all([
    IntegrityLog.count({ where: { createdAt: { [Op.gte]: since } } }),
    IntegrityLog.count({ where: { createdAt: { [Op.gte]: since }, result: 'fail' } }),
    ActivityLog.count({ where: { createdAt: { [Op.gte]: since } } }),
    ActivityLog.count({ where: { createdAt: { [Op.gte]: since }, action: 'login_failed' } }),
    ActivityLog.count({ where: { createdAt: { [Op.gte]: since }, action: { [Op.in]: ['document_uploaded', 'document_new_version'] } } }),
  ]);
  const problems = failed > 0 || failedLogins >= 5;
  await notifications.notify({
    type: 'report',
    level: failed ? 'danger' : failedLogins >= 5 ? 'warning' : 'success',
    title: failed ? `Daily report: ${failed} failed integrity check(s)` : 'Daily report: all integrity checks passed',
    message: `Last 24 hours: ${checks} integrity checks (${failed} failed), ${uploads} documents or versions added, ${actions} recorded activities, ${failedLogins} failed sign-ins.${problems ? ' Please review the Activity Log.' : ''}`,
    link: '/audit',
    permissions: [roles.P.AUDIT],
  });
  activity.log({ username: 'system', action: 'daily_report_sent', module: 'system', description: `Daily report sent: ${checks} checks (${failed} failed), ${uploads} uploads, ${failedLogins} failed sign-ins.` });
}

// Remember what was already reminded so it is not repeated every hour
const reminded = new Set();

async function reminders() {
  const now = new Date();
  const soon = new Date(now.getTime() + DAY);
  // Temporary passwords that expire within 24 hours and were not changed yet
  const expiring = await User.findAll({ where: { isActive: true, mustChangePassword: true, tempPasswordExpires: { [Op.between]: [now, soon] } } });
  for (const u of expiring) {
    const key = `temp:${u.id}:${new Date(u.tempPasswordExpires).getTime()}`;
    if (reminded.has(key)) continue;
    reminded.add(key);
    const hours = Math.max(1, Math.round((new Date(u.tempPasswordExpires) - now) / 3600000));
    await notifications.notify({ type: 'account', level: 'warning', title: `Temporary password of ${u.username} expires in ${hours} hour(s)`, message: `${u.username} has not signed in to choose a password yet. Reset the password again if they need more time.`, link: '/users', permissions: [roles.P.USERS] });
    await notifications.notify({ type: 'account', level: 'warning', title: `Your temporary password expires in ${hours} hour(s)`, message: 'Sign in and choose your own password before it expires.', userIds: [u.id], notifyActor: true });
  }
  // Emails still not confirmed after the code expired
  const unconfirmed = await User.findAll({ where: { isActive: true, emailVerified: false, email: { [Op.ne]: null }, emailVerifyExpires: { [Op.lt]: now } } });
  for (const u of unconfirmed) {
    const key = `email:${u.id}:${new Date(u.emailVerifyExpires).getTime()}`;
    if (reminded.has(key)) continue;
    reminded.add(key);
    await notifications.notify({ type: 'account', level: 'warning', title: `${u.username} has not confirmed their email`, message: `The verification code sent to ${u.email} expired. Use "Send code" in User Accounts to send a new one.`, link: '/users', permissions: [roles.P.USERS] });
  }
  if (expiring.length || unconfirmed.length) {
    activity.log({ username: 'system', action: 'reminders_sent', module: 'system', description: `Reminders: ${expiring.length} temporary password(s) expiring, ${unconfirmed.length} unconfirmed email(s).` });
  }
}

const JOBS = [
  { name: 'daily report', env: 'DAILY_REPORT_CRON', schedule: '0 7 * * *', run: dailyReport },
  { name: 'reminders', env: 'REMINDER_CRON', schedule: '0 * * * *', run: reminders },
  { name: 'notification cleanup', env: 'CLEANUP_CRON', schedule: '30 2 * * *', run: notifications.cleanup },
];

function startJobs() {
  for (const job of JOBS) {
    const schedule = process.env[job.env] || job.schedule;
    if (schedule === 'off') { console.log(`[Cron] ${job.name}: off`); continue; }
    if (!cron.validate(schedule)) { console.error(`[Cron] ${job.name}: invalid schedule "${schedule}" in ${job.env}`); continue; }
    cron.schedule(schedule, () => {
      job.run().catch(err => console.error(`[Cron] ${job.name} failed:`, err.message));
    }, { timezone: TZ });
    console.log(`[Cron] ${job.name}: "${schedule}" (${TZ})`);
  }
}

module.exports = { startJobs, dailyReport, reminders };
