'use strict';

const { Sequelize } = require('sequelize');

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    dialect: 'postgres',
    logging: process.env.NODE_ENV === 'development' ? console.log : false,
    pool: { max: 10, min: 0, acquire: 30000, idle: 10000 },
  }
);

async function connectDatabase() {
  await sequelize.authenticate();
  // users.role: old ENUM('admin','user') -> ToR roles (before sync alters tables)
  await require('../models/User').migrateRoles();
  await sequelize.sync({ alter: process.env.NODE_ENV === 'development' });
  // Email verification columns on an existing users table
  await require('../models/User').ensureEmailColumns();
  // Activity log: add-only (UPDATE / DELETE / TRUNCATE are refused by a trigger)
  await require('../models/ActivityLog').protectTable();
  // Only one active College President account (database-level guard)
  await require('../models/User').ensureRoleIndexes();
}

module.exports = { sequelize, connectDatabase };
