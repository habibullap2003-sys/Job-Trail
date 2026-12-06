const fs = require('node:fs/promises')
const path = require('node:path')
const db = require('../db')

function splitStatements(contents) {
  const withoutDatabaseSelection = contents.replace(/^\s*USE\s+`?[^`;\s]+`?\s*;\s*/i, '')
  if (/\bUSE\s+`?[^`;\s]+`?\s*;/i.test(withoutDatabaseSelection)) {
    throw new Error('Migration contains an unsupported database selection statement')
  }
  return withoutDatabaseSelection
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean)
}

async function applyStatement(connection, statement) {
  const addColumn = statement.match(
    /^ALTER\s+TABLE\s+`?([a-z0-9_]+)`?\s+ADD\s+COLUMN\s+`?([a-z0-9_]+)`?/i,
  )
  if (addColumn) {
    const [, tableName, columnName] = addColumn
    const [columns] = await connection.execute(
      `SELECT COUNT(*) AS count
       FROM information_schema.columns
       WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
      [tableName, columnName],
    )
    if (Number(columns[0]?.count) > 0) return
  }
  await connection.query(statement)
}

async function runMigrations() {
  const connection = await db.getConnection()
  try {
    await connection.query(
      `CREATE TABLE IF NOT EXISTS jobtrail_migrations (
         migration_name VARCHAR(255) PRIMARY KEY,
         applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
       )`,
    )
    const [appliedRows] = await connection.query('SELECT migration_name FROM jobtrail_migrations')
    const applied = new Set(appliedRows.map((row) => row.migration_name))
    const directory = path.join(__dirname, '..', 'migrations')
    const filenames = (await fs.readdir(directory))
      .filter((filename) => /^\d+_.+\.sql$/.test(filename))
      .sort()

    for (const filename of filenames) {
      if (applied.has(filename)) continue
      const contents = await fs.readFile(path.join(directory, filename), 'utf8')
      for (const statement of splitStatements(contents)) {
        await applyStatement(connection, statement)
      }
      await connection.execute(
        'INSERT INTO jobtrail_migrations (migration_name) VALUES (?)',
        [filename],
      )
      console.log(`Applied migration ${filename}`)
    }
  } finally {
    connection.release()
    await db.end()
  }
}

if (require.main === module) {
  runMigrations().catch((error) => {
    console.error('Database migrations failed:', error)
    process.exitCode = 1
  })
}

module.exports = { splitStatements }
