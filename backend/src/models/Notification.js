'use strict';

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

/**
 * In-app notifications: one row per person who should see it.
 * type: document_added | new_version | tamper_alert | altered_copy |
 *       filing_changed | publication_changed | account | email
 * level: info | success | warning | danger (colour of the item)
 */
const Notification = sequelize.define('Notification', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId: { type: DataTypes.UUID, allowNull: false },
  type: { type: DataTypes.STRING(40), allowNull: false },
  level: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'info' },
  title: { type: DataTypes.STRING(200), allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  link: { type: DataTypes.STRING(300), allowNull: true },
  docId: { type: DataTypes.STRING(100), allowNull: true },
  actor: { type: DataTypes.STRING(100), allowNull: true },
  isRead: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  readAt: { type: DataTypes.DATE, allowNull: true },
  emailed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'notifications',
  timestamps: true,
  updatedAt: false,
  indexes: [{ fields: ['userId', 'isRead'] }, { fields: ['createdAt'] }],
});

module.exports = Notification;
