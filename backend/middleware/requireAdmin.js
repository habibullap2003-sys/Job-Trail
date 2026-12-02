const db = require('../db')

async function requireAdmin(req, res, next) {
  try {
    const [users] = await db.execute('SELECT role FROM users WHERE id = ? LIMIT 1', [req.user.id])
    if (!users[0]) return res.status(401).json({ error: 'Your account is no longer available' })
    if (users[0].role !== 'admin') return res.status(403).json({ error: 'Administrator access is required' })
    req.user.role = 'admin'
    next()
  } catch (error) {
    if (error.code === 'ER_BAD_FIELD_ERROR' && error.message.includes('role')) {
      return res.status(503).json({
        error: 'Admin roles are not initialized. Apply backend/migrations/007_job_alerts_and_admin.sql.',
      })
    }
    next(error)
  }
}

module.exports = { requireAdmin }
