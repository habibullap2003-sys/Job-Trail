const express = require('express')
const { body, param } = require('express-validator')
const db = require('../db')
const { authenticate } = require('../middleware/authenticate')
const validateRequest = require('../utils/validateRequest')
const taxonomy = require('../../shared/job-taxonomy.json')

const router = express.Router()
router.use(authenticate)

function isAlertSchemaMissing(error) {
  return error.code === 'ER_NO_SUCH_TABLE' &&
    /job_alerts|job_alert_deliveries/.test(error.message)
}

function missingSchemaResponse(res) {
  return res.status(503).json({
    error: 'Job alert storage is not initialized. Apply backend/migrations/007_job_alerts_and_admin.sql.',
  })
}

function validSubcategory(subcategoryId, industryId) {
  return taxonomy.industries.some((industry) => (
    (!industryId || industry.id === industryId) &&
    industry.subcategories.some((subcategory) => subcategory.id === subcategoryId)
  ))
}

router.get('/', async (req, res, next) => {
  try {
    const [alerts] = await db.execute(
      'SELECT * FROM job_alerts WHERE user_id = ? ORDER BY created_at DESC, id DESC',
      [req.user.id],
    )
    res.json({ data: { alerts } })
  } catch (error) {
    if (isAlertSchemaMissing(error)) return missingSchemaResponse(res)
    next(error)
  }
})

router.post(
  '/',
  body('name').isString().trim().notEmpty().isLength({ max: 80 }),
  body('searchTerm').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
  body('industryId').optional({ values: 'falsy' }).isString().matches(/^[a-z0-9-]{1,100}$/),
  body('industryId').optional({ values: 'falsy' }).custom((value) => (
    taxonomy.industries.some((industry) => industry.id === value)
  )).withMessage('Choose an industry from the available list'),
  body('subcategoryId').optional({ values: 'falsy' }).isString().matches(/^[a-z0-9-]{1,100}$/),
  body('subcategoryId').optional({ values: 'falsy' }).custom((value, { req }) => (
    validSubcategory(value, req.body.industryId || '')
  )).withMessage('Choose a subcategory in the selected industry'),
  body('employmentType').optional({ values: 'falsy' }).isIn(taxonomy.defaults.employmentTypes),
  body('location').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('frequency').optional().isIn(['daily', 'weekly']),
  validateRequest,
  async (req, res, next) => {
    try {
      const [result] = await db.execute(
        `INSERT INTO job_alerts
          (user_id, name, search_term, industry_id, subcategory_id, employment_type, location, frequency)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.id,
          req.body.name.trim(),
          req.body.searchTerm?.trim() || null,
          req.body.industryId || null,
          req.body.subcategoryId || null,
          req.body.employmentType || null,
          req.body.location?.trim() || null,
          req.body.frequency || 'daily',
        ],
      )
      const [alerts] = await db.execute(
        'SELECT * FROM job_alerts WHERE id = ? AND user_id = ? LIMIT 1',
        [result.insertId, req.user.id],
      )
      res.status(201).json({ data: { alert: alerts[0] } })
    } catch (error) {
      if (isAlertSchemaMissing(error)) return missingSchemaResponse(res)
      next(error)
    }
  },
)

router.patch(
  '/:id',
  param('id').isInt({ min: 1 }),
  body('isActive').isBoolean().toBoolean(),
  validateRequest,
  async (req, res, next) => {
    try {
      const [result] = await db.execute(
        'UPDATE job_alerts SET is_active = ? WHERE id = ? AND user_id = ?',
        [req.body.isActive, req.params.id, req.user.id],
      )
      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Job alert not found' })
      }
      const [alerts] = await db.execute(
        'SELECT * FROM job_alerts WHERE id = ? AND user_id = ? LIMIT 1',
        [req.params.id, req.user.id],
      )
      res.json({ data: { alert: alerts[0] } })
    } catch (error) {
      if (isAlertSchemaMissing(error)) return missingSchemaResponse(res)
      next(error)
    }
  },
)

router.delete(
  '/:id',
  param('id').isInt({ min: 1 }),
  validateRequest,
  async (req, res, next) => {
    try {
      const [result] = await db.execute(
        'DELETE FROM job_alerts WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.id],
      )
      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Job alert not found' })
      }
      res.json({ data: { deleted: true } })
    } catch (error) {
      if (isAlertSchemaMissing(error)) return missingSchemaResponse(res)
      next(error)
    }
  },
)

module.exports = router
