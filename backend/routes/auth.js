const express = require('express')
const bcrypt = require('bcryptjs')
const { body } = require('express-validator')
const crypto = require('node:crypto')
const rateLimit = require('express-rate-limit').rateLimit
const db = require('../db')
const { authenticate, COOKIE_NAME, cookieOptions, setSessionCookie } = require('../middleware/authenticate')
const validateRequest = require('../utils/validateRequest')
const { escapeHtml, sendResendEmail } = require('../utils/email')

const router = express.Router()
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' },
})
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Try again in 15 minutes.' },
})
const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Try again in 15 minutes.' },
})

const emailRule = body('email')
  .isString().withMessage('Enter a valid email address')
  .bail()
  .trim()
  .isEmail().withMessage('Enter a valid email address')
  .bail()
  .customSanitizer((email) => email.toLowerCase())
  .isLength({ max: 254 }).withMessage('Email address is too long')

const passwordRule = body('password')
  .isString().withMessage('Password is required')
  .bail()
  .custom((password) => Buffer.byteLength(password, 'utf8') >= 12)
  .withMessage('Use a password with at least 12 characters')
  .bail()
  .custom((password) => Buffer.byteLength(password, 'utf8') <= 72)
  .withMessage('Password must be 72 bytes or fewer')

function isResetTokenTableMissing(error) {
  return error.code === 'ER_NO_SUCH_TABLE' && error.message.includes('password_reset_tokens')
}

function isRoleColumnMissing(error) {
  return error.code === 'ER_BAD_FIELD_ERROR' && error.message.includes('role')
}

async function findUserByEmail(email) {
  try {
    const [users] = await db.execute(
      'SELECT id, name, email, password_hash, role FROM users WHERE email = ? LIMIT 1',
      [email],
    )
    return users
  } catch (error) {
    if (!isRoleColumnMissing(error)) throw error
    const [users] = await db.execute(
      'SELECT id, name, email, password_hash FROM users WHERE email = ? LIMIT 1',
      [email],
    )
    return users.map((user) => ({ ...user, role: 'user' }))
  }
}

async function findPublicUserById(userId) {
  try {
    const [users] = await db.execute(
      'SELECT id, name, email, role FROM users WHERE id = ? LIMIT 1',
      [userId],
    )
    return users[0] || null
  } catch (error) {
    if (!isRoleColumnMissing(error)) throw error
    const [users] = await db.execute(
      'SELECT id, name, email FROM users WHERE id = ? LIMIT 1',
      [userId],
    )
    return users[0] ? { ...users[0], role: 'user' } : null
  }
}

router.post(
  '/register',
  loginLimiter,
  body('name').isString().withMessage('Name is required').bail().trim()
    .notEmpty().withMessage('Name is required').bail()
    .isLength({ max: 100 }).withMessage('Name must be 100 characters or fewer'),
  emailRule,
  passwordRule,
  validateRequest,
  async (req, res, next) => {
    try {
      const passwordHash = await bcrypt.hash(req.body.password, 12)
      const [result] = await db.execute(
        'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
        [req.body.name.trim(), req.body.email, passwordHash],
      )
      const user = {
        id: String(result.insertId),
        name: req.body.name.trim(),
        email: req.body.email,
        role: 'user',
      }
      setSessionCookie(res, user.id)
      res.status(201).json({ data: { user } })
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'An account with this email already exists' })
      }
      next(error)
    }
  },
)

router.post(
  '/login',
  loginLimiter,
  emailRule,
  body('password').isString().withMessage('Password is required'),
  validateRequest,
  async (req, res, next) => {
    try {
      const users = await findUserByEmail(req.body.email)
      const user = users[0]
      const isPasswordValid = user && await bcrypt.compare(req.body.password, user.password_hash)
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Email or password is incorrect' })
      }

      const publicUser = {
        id: String(user.id),
        name: user.name,
        email: user.email,
        role: user.role || 'user',
      }
      setSessionCookie(res, publicUser.id)
      res.json({ data: { user: publicUser } })
    } catch (error) {
      next(error)
    }
  },
)

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, cookieOptions())
  res.json({ data: { message: 'Signed out' } })
})

router.post(
  '/forgot-password',
  passwordResetLimiter,
  emailRule,
  validateRequest,
  async (req, res, next) => {
    const apiKey = process.env.RESEND_API_KEY
    const sender = process.env.EMAIL_FROM
    const appBaseUrl = process.env.APP_BASE_URL
    if (
      !apiKey ||
      apiKey.startsWith('replace_with_') ||
      !sender ||
      !appBaseUrl
    ) {
      return res.status(503).json({
        error: 'Password reset email is not configured. Set RESEND_API_KEY, EMAIL_FROM, and APP_BASE_URL.',
      })
    }

    let resetUrl
    try {
      const baseUrl = new URL(appBaseUrl)
      if (process.env.NODE_ENV === 'production' && baseUrl.protocol !== 'https:') {
        return res.status(503).json({ error: 'Password reset requires an HTTPS APP_BASE_URL in production.' })
      }
      resetUrl = new URL('/reset-password', baseUrl)
    } catch {
      return res.status(503).json({ error: 'APP_BASE_URL must be a valid absolute URL.' })
    }

    try {
      const [users] = await db.execute(
        'SELECT id, email FROM users WHERE email = ? LIMIT 1',
        [req.body.email],
      )
      if (!users[0]) {
        return res.status(202).json({
          data: { message: 'If an account exists for that email, a reset link will be sent.' },
        })
      }

      const token = crypto.randomBytes(32).toString('base64url')
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
      await db.execute(
        `DELETE FROM password_reset_tokens
         WHERE user_id = ? OR expires_at <= UTC_TIMESTAMP()`,
        [users[0].id],
      )
      await db.execute(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))`,
        [users[0].id, tokenHash],
      )

      resetUrl.searchParams.set('token', token)
      const resetLink = resetUrl.toString()
      try {
        await sendResendEmail({
          to: users[0].email,
          subject: 'Reset your JobTrail password',
          html: `<p>We received a request to reset your JobTrail password.</p><p><a href="${escapeHtml(resetLink)}">Reset your password</a></p><p>This link expires in one hour. If you did not request a reset, you can ignore this email.</p>`,
          text: `We received a request to reset your JobTrail password.\n\nReset your password: ${resetLink}\n\nThis link expires in one hour. If you did not request a reset, you can ignore this email.`,
        })
      } catch (sendError) {
        console.error('Resend password reset request failed:', sendError.message)
        await db.execute('DELETE FROM password_reset_tokens WHERE token_hash = ?', [tokenHash])
        return res.status(sendError.statusCode || 502).json({ error: 'Could not send a password reset email. Please try again later.' })
      }

      res.status(202).json({
        data: { message: 'If an account exists for that email, a reset link will be sent.' },
      })
    } catch (error) {
      if (isResetTokenTableMissing(error)) {
        return res.status(503).json({
          error: 'Password reset storage is not initialized. Apply backend/migrations/003_password_reset_tokens.sql.',
        })
      }
      next(error)
    }
  },
)

router.post(
  '/reset-password',
  resetPasswordLimiter,
  body('token').isString().isLength({ min: 43, max: 43 }).matches(/^[A-Za-z0-9_-]+$/),
  body('password').isString().withMessage('Password is required').bail()
    .custom((password) => Buffer.byteLength(password, 'utf8') >= 12)
    .withMessage('Use a password with at least 12 characters').bail()
    .custom((password) => Buffer.byteLength(password, 'utf8') <= 72)
    .withMessage('Password must be 72 bytes or fewer'),
  validateRequest,
  async (req, res, next) => {
    const tokenHash = crypto.createHash('sha256').update(req.body.token).digest('hex')
    let connection
    try {
      connection = await db.getConnection()
      await connection.beginTransaction()
      const [tokens] = await connection.execute(
        `SELECT id, user_id
         FROM password_reset_tokens
         WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()
         FOR UPDATE`,
        [tokenHash],
      )
      if (!tokens[0]) {
        await connection.rollback()
        return res.status(400).json({ error: 'This password reset link is invalid or has expired.' })
      }

      const passwordHash = await bcrypt.hash(req.body.password, 12)
      await connection.execute(
        'UPDATE users SET password_hash = ? WHERE id = ?',
        [passwordHash, tokens[0].user_id],
      )
      await connection.execute(
        'UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL',
        [tokens[0].user_id],
      )
      await connection.commit()
      res.json({ data: { message: 'Your password has been reset. Sign in with your new password.' } })
    } catch (error) {
      if (connection) {
        try {
          await connection.rollback()
        } catch (rollbackError) {
          console.error('Failed to roll back password reset:', rollbackError)
        }
      }
      if (isResetTokenTableMissing(error)) {
        return res.status(503).json({
          error: 'Password reset storage is not initialized. Apply backend/migrations/003_password_reset_tokens.sql.',
        })
      }
      next(error)
    } finally {
      connection?.release()
    }
  },
)

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await findPublicUserById(req.user.id)
    if (!user) {
      res.clearCookie(COOKIE_NAME, cookieOptions())
      return res.status(401).json({ error: 'Your account is no longer available' })
    }
    res.json({
      data: {
        user: { id: String(user.id), name: user.name, email: user.email, role: user.role || 'user' },
      },
    })
  } catch (error) {
    next(error)
  }
})

module.exports = router
