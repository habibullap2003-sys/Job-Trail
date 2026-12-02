const express = require('express')
const { body, param, query } = require('express-validator')
const db = require('../db')
const { authenticate } = require('../middleware/authenticate')
const validateRequest = require('../utils/validateRequest')

const router = express.Router()
const statuses = [
  'Interested',
  'Saved',
  'Applied',
  'Assessment',
  'Interview',
  'Shortlisted',
  'Offer',
  'Rejected',
  'Withdrawn',
]
const editableFields = {
  company: 'company',
  role: 'role',
  status: 'status',
  appliedAt: 'applied_at',
  source: 'source',
  notes: 'notes',
  salary: 'salary',
  location: 'location',
  description: 'description',
  companyWebsite: 'company_website',
  applicationUrl: 'application_url',
}
const selectFields = `id, company, role, status, applied_at, source, notes, salary, location,
  description, company_website, application_url, created_at, updated_at`

router.use(authenticate)

router.get(
  '/',
  query('search').optional().isString().trim().isLength({ max: 100 }),
  query('status').optional().isIn(statuses),
  query('sort').optional().isIn(['newest', 'oldest']),
  validateRequest,
  async (req, res, next) => {
    try {
      const conditions = ['user_id = ?']
      const values = [req.user.id]
      if (req.query.search) {
        conditions.push('(company LIKE ? OR role LIKE ?)')
        values.push(`%${req.query.search}%`, `%${req.query.search}%`)
      }
      if (req.query.status) {
        conditions.push('status = ?')
        values.push(req.query.status)
      }
      const direction = req.query.sort === 'oldest' ? 'ASC' : 'DESC'
      const [applications] = await db.execute(
        `SELECT ${selectFields} FROM applications
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at ${direction}, id ${direction}`,
        values,
      )
      res.json({ data: { applications } })
    } catch (error) {
      next(error)
    }
  },
)

router.post(
  '/',
  body('company').isString().withMessage('Company is required').bail().trim()
    .notEmpty().withMessage('Company is required').bail()
    .isLength({ max: 100 }).withMessage('Company must be 100 characters or fewer'),
  body('role').isString().withMessage('Role is required').bail().trim()
    .notEmpty().withMessage('Role is required').bail()
    .isLength({ max: 100 }).withMessage('Role must be 100 characters or fewer'),
  body('status').optional().isIn(statuses).withMessage('Choose a valid application status'),
  body('appliedAt').optional({ values: 'falsy' }).isISO8601().withMessage('Enter a valid application date'),
  body('source').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 10000 }),
  body('salary').optional({ values: 'falsy' }).isFloat({ min: 0, max: 9999999999.99 }).toFloat(),
  body('location').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 10000 }),
  body('companyWebsite').optional({ values: 'falsy' }).isURL({ require_protocol: true }).isLength({ max: 2048 }),
  body('applicationUrl').optional({ values: 'falsy' }).isURL({ require_protocol: true }).isLength({ max: 2048 }),
  validateRequest,
  async (req, res, next) => {
    let connection
    try {
      connection = await db.getConnection()
      const status = req.body.status || 'Applied'
      await connection.beginTransaction()
      const [result] = await connection.execute(
        `INSERT INTO applications
          (user_id, company, role, status, applied_at, source, notes, salary, location,
           description, company_website, application_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.id,
          req.body.company,
          req.body.role,
          status,
          req.body.appliedAt || null,
          req.body.source || null,
          req.body.notes || null,
          req.body.salary || null,
          req.body.location || null,
          req.body.description || null,
          req.body.companyWebsite || null,
          req.body.applicationUrl || null,
        ],
      )
      await connection.execute(
        `INSERT INTO application_status_history (application_id, user_id, previous_status, new_status)
         VALUES (?, ?, NULL, ?)`,
        [result.insertId, req.user.id, status],
      )
      await connection.commit()
      const [applications] = await connection.execute(
        `SELECT ${selectFields} FROM applications WHERE id = ? AND user_id = ?`,
        [result.insertId, req.user.id],
      )
      res.status(201).json({ data: { application: applications[0] } })
    } catch (error) {
      if (connection) {
        try {
          await connection.rollback()
        } catch (rollbackError) {
          console.error('Failed to roll back application creation:', rollbackError)
        }
      }
      next(error)
    } finally {
      connection?.release()
    }
  },
)

router.get(
  '/:id',
  param('id').isInt({ min: 1 }),
  validateRequest,
  async (req, res, next) => {
    try {
      const [applications] = await db.execute(
        `SELECT ${selectFields} FROM applications WHERE id = ? AND user_id = ?`,
        [req.params.id, req.user.id],
      )
      if (!applications[0]) return res.status(404).json({ error: 'Application not found' })

      const [history] = await db.execute(
        `SELECT previous_status, new_status, changed_at
         FROM application_status_history
         WHERE application_id = ? AND user_id = ?
         ORDER BY changed_at DESC, id DESC`,
        [req.params.id, req.user.id],
      )
      res.json({ data: { application: applications[0], history } })
    } catch (error) {
      next(error)
    }
  },
)

router.put(
  '/:id',
  param('id').isInt({ min: 1 }),
  body('company').optional().isString().trim().notEmpty().isLength({ max: 100 }),
  body('role').optional().isString().trim().notEmpty().isLength({ max: 100 }),
  body('status').optional().isIn(statuses),
  body('appliedAt').optional({ nullable: true, checkFalsy: true }).isISO8601(),
  body('source').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 100 }),
  body('notes').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 10000 }),
  body('salary').optional({ nullable: true, checkFalsy: true }).isFloat({ min: 0, max: 9999999999.99 }).toFloat(),
  body('location').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 200 }),
  body('description').optional({ nullable: true, checkFalsy: true }).isString().trim().isLength({ max: 10000 }),
  body('companyWebsite').optional({ nullable: true, checkFalsy: true }).isURL({ require_protocol: true }).isLength({ max: 2048 }),
  body('applicationUrl').optional({ nullable: true, checkFalsy: true }).isURL({ require_protocol: true }).isLength({ max: 2048 }),
  validateRequest,
  async (req, res, next) => {
    const updates = Object.entries(editableFields)
      .filter(([field]) => Object.hasOwn(req.body, field))
    if (updates.length === 0) {
      return res.status(400).json({ error: 'Include at least one application field to update' })
    }

    let connection
    try {
      connection = await db.getConnection()
      await connection.beginTransaction()
      const [currentRows] = await connection.execute(
        'SELECT status FROM applications WHERE id = ? AND user_id = ? FOR UPDATE',
        [req.params.id, req.user.id],
      )
      if (!currentRows[0]) {
        await connection.rollback()
        return res.status(404).json({ error: 'Application not found' })
      }

      const assignments = updates.map(([, column]) => `${column} = ?`)
      const values = updates.map(([field]) => req.body[field] === '' ? null : req.body[field])
      values.push(req.params.id, req.user.id)
      await connection.execute(
        `UPDATE applications SET ${assignments.join(', ')}
         WHERE id = ? AND user_id = ?`,
        values,
      )

      const newStatus = req.body.status
      if (newStatus && newStatus !== currentRows[0].status) {
        await connection.execute(
          `INSERT INTO application_status_history (application_id, user_id, previous_status, new_status)
           VALUES (?, ?, ?, ?)`,
          [req.params.id, req.user.id, currentRows[0].status, newStatus],
        )
      }
      await connection.commit()

      const [applications] = await connection.execute(
        `SELECT ${selectFields} FROM applications WHERE id = ? AND user_id = ?`,
        [req.params.id, req.user.id],
      )
      res.json({ data: { application: applications[0] } })
    } catch (error) {
      if (connection) {
        try {
          await connection.rollback()
        } catch (rollbackError) {
          console.error('Failed to roll back application update:', rollbackError)
        }
      }
      next(error)
    } finally {
      connection?.release()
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
        'DELETE FROM applications WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.id],
      )
      if (!result.affectedRows) return res.status(404).json({ error: 'Application not found' })
      res.json({ data: { message: 'Application deleted' } })
    } catch (error) {
      next(error)
    }
  },
)

module.exports = router
