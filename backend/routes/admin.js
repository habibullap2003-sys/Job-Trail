const express = require('express')
const { body, param, query } = require('express-validator')
const db = require('../db')
const { authenticate } = require('../middleware/authenticate')
const { requireAdmin } = require('../middleware/requireAdmin')
const validateRequest = require('../utils/validateRequest')

const router = express.Router()
router.use(authenticate, requireAdmin)

function isAdminSchemaMissing(error) {
  return error.code === 'ER_NO_SUCH_TABLE' &&
    /job_catalog|admin_job_review_log/.test(error.message)
}

function missingSchemaResponse(res) {
  return res.status(503).json({
    error: 'Admin job review storage is not initialized. Apply backend/migrations/007_job_alerts_and_admin.sql.',
  })
}

router.get(
  '/jobs',
  query('status').optional().isIn(['active', 'closed']),
  query('verificationStatus').optional().isIn(['unverified', 'verified', 'expired']),
  validateRequest,
  async (req, res, next) => {
    const conditions = []
    const values = []
    if (req.query.status) {
      conditions.push('status = ?')
      values.push(req.query.status)
    }
    if (req.query.verificationStatus) {
      conditions.push('verification_status = ?')
      values.push(req.query.verificationStatus)
    }
    try {
      const [jobs] = await db.execute(
        `SELECT id, source, external_id, title, company, status, verification_status,
                location, category, industry_id, subcategory_id, application_url,
                published_at, last_fetched_at
         FROM job_catalog
         ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY last_fetched_at DESC
         LIMIT 200`,
        values,
      )
      res.json({ data: { jobs } })
    } catch (error) {
      if (isAdminSchemaMissing(error)) return missingSchemaResponse(res)
      next(error)
    }
  },
)

router.patch(
  '/jobs/:id',
  param('id').isInt({ min: 1 }),
  body('status').optional().isIn(['active', 'closed']),
  body('verificationStatus').optional().isIn(['unverified', 'verified', 'expired']),
  validateRequest,
  async (req, res, next) => {
    if (req.body.status === undefined && req.body.verificationStatus === undefined) {
      return res.status(400).json({ error: 'Provide a status or verificationStatus change' })
    }

    const connection = await db.getConnection()
    let transactionStarted = false
    try {
      await connection.beginTransaction()
      transactionStarted = true
      const [jobs] = await connection.execute(
        `SELECT id, status, verification_status
         FROM job_catalog
         WHERE id = ?
         FOR UPDATE`,
        [req.params.id],
      )
      const job = jobs[0]
      if (!job) {
        await connection.rollback()
        transactionStarted = false
        return res.status(404).json({ error: 'Job listing not found' })
      }

      const nextStatus = req.body.status || job.status
      const nextVerificationStatus = req.body.verificationStatus || job.verification_status
      if (nextStatus === 'active' && nextVerificationStatus === 'expired') {
        await connection.rollback()
        transactionStarted = false
        return res.status(400).json({ error: 'An expired listing cannot be reopened' })
      }

      await connection.execute(
        `UPDATE job_catalog
         SET status = ?, verification_status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [nextStatus, nextVerificationStatus, req.params.id],
      )
      await connection.execute(
        `INSERT INTO admin_job_review_log (admin_user_id, job_catalog_id, action, details)
         VALUES (?, ?, 'job.reviewed', ?)`,
        [
          req.user.id,
          req.params.id,
          JSON.stringify({
            previous: {
              status: job.status,
              verificationStatus: job.verification_status,
            },
            next: {
              status: nextStatus,
              verificationStatus: nextVerificationStatus,
            },
          }),
        ],
      )
      await connection.commit()
      transactionStarted = false
      res.json({
        data: {
          job: {
            id: String(req.params.id),
            status: nextStatus,
            verification_status: nextVerificationStatus,
          },
        },
      })
    } catch (error) {
      if (transactionStarted) {
        try {
          await connection.rollback()
        } catch (rollbackError) {
          console.error('Failed to roll back an admin job review:', rollbackError)
        }
      }
      if (isAdminSchemaMissing(error)) return missingSchemaResponse(res)
      next(error)
    } finally {
      connection.release()
    }
  },
)

module.exports = router
