'use strict';

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

/**
 * Activity log / audit trail of everything people do in DocuChain:
 * sign-in and sign-out, accounts, documents, filing, publishing, checks.
 * Rows can only be added: a database trigger refuses UPDATE and DELETE, and
 * every row carries a SHA-256 hash of itself plus the previous row's hash
 * (a hash chain), so a row changed or removed directly in the database is
 * detected by "Check the log" (GET /api/activity/verify).
 */
const ActivityLog = sequelize.define('ActivityLog', {
  id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
  userId: { type: DataTypes.UUID, allowNull: true },
  username: { type: DataTypes.STRING(100), allowNull: true },
  role: { type: DataTypes.STRING(40), allowNull: true },
  action: { type: DataTypes.STRING(60), allowNull: false },
  module: { type: DataTypes.STRING(40), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'success' }, // success | failed | pending | warning
  targetId: { type: DataTypes.STRING(100), allowNull: true },
  ip: { type: DataTypes.STRING(64), allowNull: true },
  prevHash: { type: DataTypes.STRING(64), allowNull: true },
  hash: { type: DataTypes.STRING(64), allowNull: false },
}, {
  tableName: 'activity_logs',
  timestamps: true,
  updatedAt: false,
  indexes: [{ fields: ['createdAt'] }, { fields: ['module'] }, { fields: ['username'] }],
});

/** Database guard: the activity log can be added to, never edited or emptied. */
ActivityLog.protectTable = async () => {
  await sequelize.query(`
    CREATE OR REPLACE FUNCTION docuchain_activity_logs_readonly() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'The DocuChain activity log cannot be changed or deleted';
    END;
    $$ LANGUAGE plpgsql`);
  await sequelize.query('DROP TRIGGER IF EXISTS activity_logs_readonly ON "activity_logs"');
  await sequelize.query(`CREATE TRIGGER activity_logs_readonly BEFORE UPDATE OR DELETE ON "activity_logs"
    FOR EACH ROW EXECUTE FUNCTION docuchain_activity_logs_readonly()`);
  await sequelize.query('DROP TRIGGER IF EXISTS activity_logs_no_truncate ON "activity_logs"');
  await sequelize.query(`CREATE TRIGGER activity_logs_no_truncate BEFORE TRUNCATE ON "activity_logs"
    FOR EACH STATEMENT EXECUTE FUNCTION docuchain_activity_logs_readonly()`);
};

module.exports = ActivityLog;
