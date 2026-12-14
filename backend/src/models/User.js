'use strict';

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const bcrypt = require('bcryptjs');
const roles = require('../config/roles');

const User = sequelize.define('User', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  username: {
    type: DataTypes.STRING(100),
    allowNull: false,
    unique: true,
    validate: { len: [3, 100] },
  },
  password: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  // One of the ToR-based roles in config/roles.js (was ENUM('admin','user'))
  role: {
    type: DataTypes.STRING(40),
    allowNull: false,
    defaultValue: roles.DEFAULT_ROLE,
    validate: { isIn: [roles.ROLE_KEYS] },
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  // Email verification: an account with an email must confirm it (6-digit
  // code or the link in the email) before it can sign in. Accounts without an
  // email (made before this feature) can still sign in and are asked to add one.
  email: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  emailVerified: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
  // Only SHA-256 hashes of the code and the link token are stored
  emailVerifyCodeHash: { type: DataTypes.STRING(64), allowNull: true },
  emailVerifyTokenHash: { type: DataTypes.STRING(64), allowNull: true },
  emailVerifyExpires: { type: DataTypes.DATE, allowNull: true },
  emailVerifyAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  // Accounts made by the administrator get an emailed temporary password that
  // must be changed at first sign-in and stops working after it expires
  mustChangePassword: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  tempPasswordExpires: { type: DataTypes.DATE, allowNull: true },
  // Forgot password: hash of the one-time reset link token
  resetTokenHash: { type: DataTypes.STRING(64), allowNull: true },
  resetTokenExpires: { type: DataTypes.DATE, allowNull: true },
  lastLoginAt: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'users',
  timestamps: true,
});

// Hash password before save
User.beforeCreate(async (user) => {
  user.password = await bcrypt.hash(user.password, 10);
});

User.beforeUpdate(async (user) => {
  if (user.changed('password')) {
    user.password = await bcrypt.hash(user.password, 10);
  }
});

// Demo accounts, one per role (local setup only, never in production)
const DEMO_ACCOUNTS = [
  { username: 'admin', password: 'admin123', role: 'admin' },
  { username: 'president', password: 'president123', role: 'college_president' },
  { username: 'secretary', password: 'secretary123', role: 'board_secretary' },
  { username: 'collegesec', password: 'collegesec123', role: 'college_secretary' },
  { username: 'trustee', password: 'trustee123', role: 'board_member' },
  { username: 'auditor', password: 'auditor123', role: 'internal_auditor' },
  { username: 'pio', password: 'pio123', role: 'public_info' },
  { username: 'staff', password: 'staff123', role: 'office_staff' },
];

/**
 * Accounts made before roles existed: the role column was ENUM('admin','user').
 * Turn it into text and map "user" to the role that replaced it. Safe to run
 * on every start (does nothing once done). Runs before sequelize.sync().
 */
User.migrateRoles = async () => {
  const [cols] = await sequelize.query(
    "SELECT data_type, udt_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'role'"
  );
  if (!cols.length) return; // new database: sync() creates the table
  if (cols[0].data_type === 'USER-DEFINED') {
    await sequelize.query('ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT');
    await sequelize.query('ALTER TABLE "users" ALTER COLUMN "role" TYPE VARCHAR(40) USING "role"::text');
    await sequelize.query(`DROP TYPE IF EXISTS "${cols[0].udt_name}"`);
    console.log('[DB] users.role changed from ENUM to text for the ToR roles');
  }
  await sequelize.query(`ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT '${roles.DEFAULT_ROLE}'`);
  for (const [oldRole, newRole] of Object.entries(roles.LEGACY_ROLES)) {
    const [, meta] = await sequelize.query('UPDATE "users" SET "role" = :newRole WHERE "role" = :oldRole', { replacements: { oldRole, newRole } });
    const n = meta?.rowCount || 0;
    if (n) console.log(`[DB] ${n} account(s) with role "${oldRole}" are now "${newRole}"`);
  }
};

/**
 * Database guard for unique roles (College President): at most one ACTIVE
 * account per such role. Runs after sync() so the table exists.
 */
User.ensureRoleIndexes = async () => {
  for (const role of roles.UNIQUE_ROLES) {
    await sequelize.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "users_one_active_${role}" ON "users" ("role") WHERE "role" = '${role}' AND "isActive" = true`
    );
  }
};

/**
 * Email columns for databases made before email verification existed.
 * sync() only alters tables in development, so add them here (safe to repeat).
 */
User.ensureEmailColumns = async () => {
  // (also the temporary-password and password-reset columns)
  const cols = [
    ['email', 'VARCHAR(255)'],
    ['emailVerified', 'BOOLEAN NOT NULL DEFAULT false'],
    ['emailVerifiedAt', 'TIMESTAMP WITH TIME ZONE'],
    ['emailVerifyCodeHash', 'VARCHAR(64)'],
    ['emailVerifyTokenHash', 'VARCHAR(64)'],
    ['emailVerifyExpires', 'TIMESTAMP WITH TIME ZONE'],
    ['emailVerifyAttempts', 'INTEGER NOT NULL DEFAULT 0'],
    ['mustChangePassword', 'BOOLEAN NOT NULL DEFAULT false'],
    ['tempPasswordExpires', 'TIMESTAMP WITH TIME ZONE'],
    ['resetTokenHash', 'VARCHAR(64)'],
    ['resetTokenExpires', 'TIMESTAMP WITH TIME ZONE'],
    ['lastLoginAt', 'TIMESTAMP WITH TIME ZONE'],
  ];
  for (const [name, type] of cols) {
    await sequelize.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "${name}" ${type}`);
  }
  // One account per email address (case-insensitive)
  await sequelize.query('CREATE UNIQUE INDEX IF NOT EXISTS "users_email_unique" ON "users" (LOWER("email")) WHERE "email" IS NOT NULL');
};

/** Must this account confirm its email before signing in? */
User.prototype.needsEmailVerification = function needsEmailVerification() {
  return !!this.email && !this.emailVerified;
};

/** Error message when `role` is unique and another active account holds it, else null. */
User.uniqueRoleConflict = async (role, exceptId = null) => {
  if (!roles.UNIQUE_ROLES.includes(role)) return null;
  const holder = await User.findOne({ where: { role, isActive: true } });
  if (!holder || holder.id === exceptId) return null;
  return `Only one active ${roles.describe(role).label} account is allowed; "${holder.username}" already holds it. Change or deactivate that account first.`;
};

// Seed the first admin (production) or the demo accounts (local)
User.seedDefaults = async () => {
  if (process.env.NODE_ENV === 'production') {
    // Online: only an admin is created, with the password from ADMIN_PASSWORD
    if (await User.count() > 0) return;
    if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 10) {
      throw new Error('Set ADMIN_PASSWORD (at least 10 characters) for the first admin account.');
    }
    // ADMIN_EMAIL (optional) is trusted as verified: it comes from the server owner
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase() || null;
    await User.create({ username: 'admin', password: process.env.ADMIN_PASSWORD, role: 'admin', email, emailVerified: !!email, emailVerifiedAt: email ? new Date() : null });
    console.log('[DB] Admin account created from ADMIN_PASSWORD');
    return;
  }
  // Local: add any missing demo account (existing accounts are not changed)
  const created = [];
  for (const account of DEMO_ACCOUNTS) {
    if (await User.findOne({ where: { username: account.username } })) continue;
    if (await User.uniqueRoleConflict(account.role)) continue;
    // Demo accounts have no email and count as verified, so they sign in at once
    await User.create({ ...account, emailVerified: true });
    created.push(account.username);
  }
  if (created.length) console.log('[DB] Demo accounts seeded:', created.join(', '));
};

User.DEMO_ACCOUNTS = DEMO_ACCOUNTS;

module.exports = User;