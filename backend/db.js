const mysql = require('mysql2/promise')
require('dotenv').config()

const db = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  socketPath: process.env.DB_SOCKET || undefined,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'jobtrail',

  ssl: process.env.DB_SSL === 'false'
    ? undefined
    : { minVersion: 'TLSv1.2' },

  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
})

module.exports = db
