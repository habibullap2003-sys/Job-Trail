const express = require('express')
const bcrypt = require('bcryptjs')
const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const multer = require('multer')
const rateLimit = require('express-rate-limit').rateLimit
const { body, param } = require('express-validator')
const db = require('../db')
const { authenticate } = require('../middleware/authenticate')
const profileFiles = require('../services/profileFiles')
const validateRequest = require('../utils/validateRequest')
const { EmailServiceError, escapeHtml, sendResendEmail } = require('../utils/email')

const router = express.Router()
const migrationError =
  'Profile storage is not initialized. Apply backend/migrations/004_profile_management.sql.'
const phoneMigrationError =
  'Phone verification storage is not initialized. Apply backend/migrations/005_phone_verification.sql.'
const photoMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const certificateMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png'])
const fileExtensions = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}
const emailChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many email change requests. Try again in 15 minutes.' },
})
const emailConfirmationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many email confirmation attempts. Try again in 15 minutes.' },
})
const phoneVerificationStartLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many phone verification requests. Try again in 15 minutes.' },
})
const phoneVerificationCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many phone verification attempts. Try again in 15 minutes.' },
})

class TwilioVerifyError extends Error {
  constructor(message, statusCode) {
    super(message)
    this.name = 'TwilioVerifyError'
    this.statusCode = statusCode
  }
}

function isProfileSchemaMissing(error) {
  return error.code === 'ER_NO_SUCH_TABLE' &&
    /user_profiles|profile_certificates|profile_email_change_tokens/.test(error.message)
}

function getProfileMigrationError(error) {
  if (isProfileSchemaMissing(error)) return migrationError
  if (error.code === 'ER_BAD_FIELD_ERROR' && error.message.includes('phone_verified_at')) {
    return phoneMigrationError
  }
  return null
}

function jsonArray(value) {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string') return []
  const parsed = JSON.parse(value)
  return Array.isArray(parsed) ? parsed : []
}

function getUploadRoot() {
  return path.resolve(__dirname, '..', process.env.PROFILE_UPLOAD_DIR || 'uploads/profile')
}

function getUserUploadDirectory(userId) {
  if (!/^\d+$/.test(userId)) throw new Error('Authenticated user id is invalid')
  return path.join(getUploadRoot(), userId)
}

function getStoredFilePath(userId, filename) {
  if (!profileFiles.getObjectKey(userId, filename)) return null
  return path.join(getUserUploadDirectory(userId), filename)
}

function createUploader(allowedMimeTypes, fileSize) {
  const storage = profileFiles.isRemoteStorageEnabled()
    ? multer.memoryStorage()
    : multer.diskStorage({
      destination(req, file, callback) {
        const directory = getUserUploadDirectory(req.user.id)
        fs.mkdir(directory, { recursive: true }).then(
          () => callback(null, directory),
          callback,
        )
      },
      filename(req, file, callback) {
        callback(null, `${crypto.randomUUID()}${fileExtensions[file.mimetype]}`)
      },
    })

  return multer({
    storage,
    limits: { fileSize, files: 1 },
    fileFilter(req, file, callback) {
      if (!allowedMimeTypes.has(file.mimetype)) {
        const error = new Error('Use a supported JPG, PNG, WebP, or PDF file.')
        error.statusCode = 400
        return callback(error)
      }
      callback(null, true)
    },
  })
}

const uploadPhoto = createUploader(photoMimeTypes, 5 * 1024 * 1024)
const uploadCertificate = createUploader(certificateMimeTypes, 10 * 1024 * 1024)

function handleUploadError(error, req, res, next) {
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400
    return res.status(status).json({
      error: status === 413 ? 'The file is larger than the allowed size.' : 'The uploaded file was rejected.',
    })
  }
  if (error.statusCode === 400) return res.status(400).json({ error: error.message })
  next(error)
}

async function removeLocalFile(filePath) {
  try {
    await fs.unlink(filePath)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function cleanupAfterError(filePath) {
  try {
    await removeLocalFile(filePath)
  } catch (cleanupError) {
    console.error('Failed to clean up a profile upload:', cleanupError)
  }
}

function fileSignatureMatches(file) {
  const contents = file.buffer
  if (file.mimetype === 'image/jpeg') {
    return contents.length >= 3 && contents[0] === 0xff && contents[1] === 0xd8 && contents[2] === 0xff
  }
  if (file.mimetype === 'image/png') {
    return contents.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  }
  if (file.mimetype === 'image/webp') {
    return contents.length >= 12 &&
      contents.toString('ascii', 0, 4) === 'RIFF' &&
      contents.toString('ascii', 8, 12) === 'WEBP'
  }
  return file.mimetype === 'application/pdf' && contents.toString('ascii', 0, 5) === '%PDF-'
}

async function validateUploadedFile(file) {
  const contents = file.buffer || await fs.readFile(file.path)
  if (fileSignatureMatches({ ...file, buffer: contents })) return true
  if (file.path) await removeLocalFile(file.path)
  return false
}

function getUploadedFilename(file) {
  return file.filename || `${crypto.randomUUID()}${fileExtensions[file.mimetype]}`
}

async function removeStoredProfileFile(userId, filename) {
  const filePath = getStoredFilePath(userId, filename)
  if (!filePath) throw new Error('Stored profile filename is invalid')
  await profileFiles.removeProfileFile(userId, filename, filePath)
}

function buildEmailChangeUrl(email) {
  let baseUrl
  try {
    baseUrl = new URL(process.env.APP_BASE_URL)
  } catch {
    throw new EmailServiceError('APP_BASE_URL must be a valid absolute URL', 503)
  }
  if (!['http:', 'https:'].includes(baseUrl.protocol)) {
    throw new EmailServiceError('APP_BASE_URL must use HTTP or HTTPS', 503)
  }
  if (process.env.NODE_ENV === 'production' && baseUrl.protocol !== 'https:') {
    throw new EmailServiceError('Profile email changes require an HTTPS APP_BASE_URL in production', 503)
  }
  const url = new URL('/verify-email-change', baseUrl)
  url.searchParams.set('email', email)
  return url.toString()
}

function hashEmailChangeCode(code, email) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET)
    .update(`${email.toLowerCase()}:${code}`)
    .digest('hex')
}

function getTwilioConfiguration() {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) return null
  return {
    accountSid: TWILIO_ACCOUNT_SID,
    authToken: TWILIO_AUTH_TOKEN,
    serviceSid: TWILIO_VERIFY_SERVICE_SID,
  }
}

function normalizePhoneNumber(phone) {
  const normalized = phone?.replace(/[\s().-]/g, '')
  return normalized && /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null
}

async function callTwilioVerify(action, values) {
  const configuration = getTwilioConfiguration()
  if (!configuration) {
    throw new TwilioVerifyError(
      'Phone verification is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID.',
      503,
    )
  }

  let response
  try {
    const credentials = Buffer.from(`${configuration.accountSid}:${configuration.authToken}`).toString('base64')
    response = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(configuration.serviceSid)}/${action}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams(values),
        signal: AbortSignal.timeout(10000),
      },
    )
  } catch {
    throw new TwilioVerifyError('Twilio Verify could not be reached. Try again later.', 502)
  }

  if (!response.ok) {
    console.error(`Twilio Verify ${action} failed with HTTP ${response.status}`)
    if (action === 'VerificationCheck' && [400, 404].includes(response.status)) {
      throw new TwilioVerifyError('That phone verification code is invalid or expired.', 400)
    }
    if (response.status === 429) {
      throw new TwilioVerifyError('Too many verification requests. Try again later.', 429)
    }
    throw new TwilioVerifyError('Twilio Verify could not complete the request. Try again later.', 502)
  }

  try {
    return await response.json()
  } catch {
    throw new TwilioVerifyError('Twilio Verify returned an invalid response. Try again later.', 502)
  }
}

function profileInputRules() {
  return [
    body('name').isString().trim().notEmpty().isLength({ max: 100 }),
    body('phone').optional({ values: 'falsy' }).isString().trim()
      .matches(/^[+0-9().\-\s]{7,32}$/).withMessage('Enter a valid phone number'),
    body('education').isArray({ max: 10 }).withMessage('Add no more than 10 education entries'),
    body('education.*.institution').isString().trim().notEmpty().isLength({ max: 160 }),
    body('education.*.degree').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
    body('education.*.field').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
    body('education.*.startDate').optional({ values: 'falsy' }).isString().isLength({ max: 10 }),
    body('education.*.endDate').optional({ values: 'falsy' }).isString().isLength({ max: 10 }),
    body('experience').isArray({ max: 10 }).withMessage('Add no more than 10 experience entries'),
    body('experience.*.company').isString().trim().notEmpty().isLength({ max: 160 }),
    body('experience.*.role').isString().trim().notEmpty().isLength({ max: 160 }),
    body('experience.*.startDate').optional({ values: 'falsy' }).isString().isLength({ max: 10 }),
    body('experience.*.endDate').optional({ values: 'falsy' }).isString().isLength({ max: 10 }),
    body('experience.*.description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 2000 }),
    body('internships').isArray({ max: 10 }).withMessage('Add no more than 10 internship entries'),
    body('internships.*.company').isString().trim().notEmpty().isLength({ max: 160 }),
    body('internships.*.role').isString().trim().notEmpty().isLength({ max: 160 }),
    body('internships.*.startDate').optional({ values: 'falsy' }).isString().isLength({ max: 10 }),
    body('internships.*.endDate').optional({ values: 'falsy' }).isString().isLength({ max: 10 }),
    body('internships.*.description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 2000 }),
  ]
}

router.post(
  '/email-change/confirm',
  emailConfirmationLimiter,
  body('email').isString().trim().isEmail().isLength({ max: 254 })
    .customSanitizer((email) => email.toLowerCase()),
  body('code').isString().matches(/^\d{6}$/),
  validateRequest,
  async (req, res, next) => {
    const tokenHash = hashEmailChangeCode(req.body.code, req.body.email)
    let connection
    try {
      connection = await db.getConnection()
      await connection.beginTransaction()
      const [tokens] = await connection.execute(
        `SELECT id, user_id, new_email
         FROM profile_email_change_tokens
         WHERE token_hash = ? AND new_email = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()
         FOR UPDATE`,
        [tokenHash, req.body.email],
      )
      if (!tokens[0]) {
        await connection.rollback()
        return res.status(400).json({ error: 'This email verification code is invalid or has expired.' })
      }

      try {
        await connection.execute(
          'UPDATE users SET email = ? WHERE id = ?',
          [tokens[0].new_email, tokens[0].user_id],
        )
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          await connection.rollback()
          return res.status(409).json({ error: 'That email address is already associated with an account.' })
        }
        throw error
      }
      await connection.execute(
        'UPDATE profile_email_change_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL',
        [tokens[0].user_id],
      )
      await connection.commit()
      res.json({
        data: {
          message: 'Your login email has been updated.',
          email: tokens[0].new_email,
        },
      })
    } catch (error) {
      if (connection) {
        try {
          await connection.rollback()
        } catch (rollbackError) {
          console.error('Failed to roll back profile email confirmation:', rollbackError)
        }
      }
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      next(error)
    } finally {
      connection?.release()
    }
  },
)

router.use(authenticate)

router.get('/', async (req, res, next) => {
  try {
    const [users] = await db.execute(
      `SELECT u.id, u.name, u.email, p.phone, p.phone_verified_at,
              p.education, p.experience, p.internships, p.photo_filename
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [req.user.id],
    )
    if (!users[0]) return res.status(404).json({ error: 'Profile not found' })

    const [certificates] = await db.execute(
      `SELECT id, display_name, mime_type, created_at
       FROM profile_certificates
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC`,
      [req.user.id],
    )
    const profile = users[0]
    res.json({
      data: {
        user: { id: String(profile.id), name: profile.name, email: profile.email },
        profile: {
          phone: profile.phone || '',
          phoneVerified: Boolean(profile.phone_verified_at),
          education: jsonArray(profile.education),
          experience: jsonArray(profile.experience),
          internships: jsonArray(profile.internships),
          hasPhoto: Boolean(profile.photo_filename),
        },
        certificates: certificates.map((certificate) => ({
          id: String(certificate.id),
          name: certificate.display_name,
          mimeType: certificate.mime_type,
          createdAt: certificate.created_at,
        })),
      },
    })
  } catch (error) {
    const setupError = getProfileMigrationError(error)
    if (setupError) return res.status(503).json({ error: setupError })
    next(error)
  }
})

router.put(
  '/',
  ...profileInputRules(),
  validateRequest,
  async (req, res, next) => {
    let connection
    try {
      connection = await db.getConnection()
      await connection.beginTransaction()
      await connection.execute(
        'UPDATE users SET name = ? WHERE id = ?',
        [req.body.name.trim(), req.user.id],
      )
      await connection.execute(
        `INSERT INTO user_profiles (user_id, phone, education, experience, internships)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           phone_verified_at = IF(phone <=> VALUES(phone), phone_verified_at, NULL),
           phone = VALUES(phone),
           education = VALUES(education),
           experience = VALUES(experience),
           internships = VALUES(internships)`,
        [
          req.user.id,
          req.body.phone?.trim() || null,
          JSON.stringify(req.body.education),
          JSON.stringify(req.body.experience),
          JSON.stringify(req.body.internships),
        ],
      )
      const [profiles] = await connection.execute(
        'SELECT phone_verified_at FROM user_profiles WHERE user_id = ? LIMIT 1',
        [req.user.id],
      )
      await connection.commit()
      res.json({
        data: {
          user: { id: req.user.id, name: req.body.name.trim() },
          profile: {
            phone: req.body.phone?.trim() || '',
            phoneVerified: Boolean(profiles[0]?.phone_verified_at),
            education: req.body.education,
            experience: req.body.experience,
            internships: req.body.internships,
          },
        },
      })
    } catch (error) {
      if (connection) {
        try {
          await connection.rollback()
        } catch (rollbackError) {
          console.error('Failed to roll back profile update:', rollbackError)
        }
      }
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      next(error)
    } finally {
      connection?.release()
    }
  },
)

router.post(
  '/email-change',
  emailChangeLimiter,
  body('email').isString().trim().isEmail().isLength({ max: 254 })
    .customSanitizer((email) => email.toLowerCase()),
  body('currentPassword').isString().notEmpty(),
  validateRequest,
  async (req, res, next) => {
    const apiKey = process.env.RESEND_API_KEY
    const sender = process.env.EMAIL_FROM
    const appBaseUrl = process.env.APP_BASE_URL
    if (!apiKey || apiKey.startsWith('replace_with_') || !sender || !appBaseUrl) {
      return res.status(503).json({
        error: 'Email changes require RESEND_API_KEY, EMAIL_FROM, and APP_BASE_URL to be configured.',
      })
    }
    let verificationUrl
    try {
      verificationUrl = buildEmailChangeUrl(req.body.email)
    } catch (urlError) {
      return res.status(urlError.statusCode || 503).json({ error: urlError.message })
    }

    try {
      const [users] = await db.execute(
        'SELECT id, email, password_hash FROM users WHERE id = ? LIMIT 1',
        [req.user.id],
      )
      const user = users[0]
      if (!user) return res.status(404).json({ error: 'Account not found' })
      if (!await bcrypt.compare(req.body.currentPassword, user.password_hash)) {
        return res.status(403).json({ error: 'Current password is incorrect.' })
      }
      if (req.body.email === user.email.toLowerCase()) {
        return res.status(400).json({ error: 'Enter a different email address.' })
      }

      const [existingUsers] = await db.execute(
        'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
        [req.body.email, req.user.id],
      )
      if (existingUsers[0]) {
        return res.status(409).json({ error: 'That email address is already associated with an account.' })
      }

      const code = String(crypto.randomInt(100000, 1000000))
      const tokenHash = hashEmailChangeCode(code, req.body.email)
      await db.execute(
        `DELETE FROM profile_email_change_tokens
         WHERE user_id = ? OR expires_at <= UTC_TIMESTAMP()`,
        [req.user.id],
      )
      await db.execute(
        `INSERT INTO profile_email_change_tokens (user_id, new_email, token_hash, expires_at)
         VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))`,
        [req.user.id, req.body.email, tokenHash],
      )

      try {
        await sendResendEmail({
          to: req.body.email,
          subject: 'Your JobTrail email verification code',
          html: `<p>Use this code to confirm your new JobTrail login email:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p><a href="${escapeHtml(verificationUrl)}">Open the verification page</a></p><p>The code expires in 10 minutes. If you did not request this change, you can ignore this email.</p>`,
          text: `Your JobTrail email verification code is: ${code}\n\nEnter it at ${verificationUrl}\n\nThe code expires in 10 minutes. If you did not request this change, you can ignore this email.`,
        })
      } catch (sendError) {
        console.error('Resend profile email change failed:', sendError.message)
        await db.execute('DELETE FROM profile_email_change_tokens WHERE token_hash = ?', [tokenHash])
        return res.status(sendError.statusCode || 502).json({
          error: 'Could not send an email verification code. Please try again later.',
        })
      }

      res.status(202).json({
        data: { message: `A 6-digit verification code was sent to ${req.body.email}. It expires in 10 minutes.` },
      })
    } catch (error) {
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      next(error)
    }
  },
)

router.post('/phone-verification', phoneVerificationStartLimiter, async (req, res, next) => {
  if (!getTwilioConfiguration()) {
    return res.status(503).json({
      error: 'Phone verification is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID.',
    })
  }

  try {
    const [profiles] = await db.execute(
      'SELECT phone, phone_verified_at FROM user_profiles WHERE user_id = ? LIMIT 1',
      [req.user.id],
    )
    const profile = profiles[0]
    if (!profile?.phone) return res.status(400).json({ error: 'Add a phone number to your profile first.' })
    if (profile.phone_verified_at) return res.status(409).json({ error: 'This phone number is already verified.' })
    const phone = normalizePhoneNumber(profile.phone)
    if (!phone) {
      return res.status(400).json({
        error: 'Enter a valid phone number in international format, including the + country code.',
      })
    }

    const verification = await callTwilioVerify('Verifications', { To: phone, Channel: 'sms' })
    if (verification?.status !== 'pending') {
      throw new TwilioVerifyError('Twilio Verify could not start the request. Try again later.', 502)
    }
    res.status(202).json({ data: { message: `A verification code was sent to ${phone}.` } })
  } catch (error) {
    const setupError = getProfileMigrationError(error)
    if (setupError) return res.status(503).json({ error: setupError })
    if (error instanceof TwilioVerifyError) return res.status(error.statusCode).json({ error: error.message })
    next(error)
  }
})

router.post(
  '/phone-verification/confirm',
  phoneVerificationCheckLimiter,
  body('code').isString().matches(/^\d{6}$/),
  validateRequest,
  async (req, res, next) => {
    if (!getTwilioConfiguration()) {
      return res.status(503).json({
        error: 'Phone verification is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID.',
      })
    }

    try {
      const [profiles] = await db.execute(
        'SELECT phone, phone_verified_at FROM user_profiles WHERE user_id = ? LIMIT 1',
        [req.user.id],
      )
      const profile = profiles[0]
      if (!profile?.phone) return res.status(400).json({ error: 'Add a phone number to your profile first.' })
      if (profile.phone_verified_at) return res.status(409).json({ error: 'This phone number is already verified.' })
      const phone = normalizePhoneNumber(profile.phone)
      if (!phone) {
        return res.status(400).json({
          error: 'Enter a valid phone number in international format, including the + country code.',
        })
      }

      const verification = await callTwilioVerify('VerificationCheck', { To: phone, Code: req.body.code })
      if (verification.status !== 'approved') {
        return res.status(400).json({ error: 'That phone verification code is invalid or expired.' })
      }
      const [result] = await db.execute(
        `UPDATE user_profiles SET phone_verified_at = UTC_TIMESTAMP()
         WHERE user_id = ? AND phone = ? AND phone_verified_at IS NULL`,
        [req.user.id, profile.phone],
      )
      if (!result.affectedRows) {
        return res.status(409).json({ error: 'Your phone number changed. Request a new verification code.' })
      }
      res.json({ data: { message: 'Your phone number has been verified.', phoneVerified: true } })
    } catch (error) {
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      if (error instanceof TwilioVerifyError) return res.status(error.statusCode).json({ error: error.message })
      next(error)
    }
  },
)

router.post(
  '/photo',
  uploadPhoto.single('photo'),
  handleUploadError,
  async (req, res, next) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a profile photo to upload.' })
    let profileUpdated = false
    let storedFilename
    try {
      const valid = await validateUploadedFile(req.file)
      if (!valid) return res.status(400).json({ error: 'The uploaded file is not a valid image.' })

      storedFilename = getUploadedFilename(req.file)
      await profileFiles.storeProfileFile(req.user.id, storedFilename, req.file)
      const [oldProfiles] = await db.execute(
        'SELECT photo_filename FROM user_profiles WHERE user_id = ? LIMIT 1',
        [req.user.id],
      )
      await db.execute(
        `INSERT INTO user_profiles (user_id, phone, education, experience, internships, photo_filename)
         VALUES (?, NULL, JSON_ARRAY(), JSON_ARRAY(), JSON_ARRAY(), ?)
         ON DUPLICATE KEY UPDATE photo_filename = VALUES(photo_filename)`,
        [req.user.id, storedFilename],
      )
      profileUpdated = true
      if (oldProfiles[0]?.photo_filename) {
        if (getStoredFilePath(req.user.id, oldProfiles[0].photo_filename)) {
          try {
            await removeStoredProfileFile(req.user.id, oldProfiles[0].photo_filename)
          } catch (cleanupError) {
            console.error('Failed to clean up the previous profile photo:', cleanupError)
          }
        } else {
          console.error('Skipped cleaning up a profile photo with an invalid stored filename')
        }
      }
      res.status(201).json({ data: { message: 'Profile photo updated.' } })
    } catch (error) {
      if (!profileUpdated && storedFilename) {
        try {
          await removeStoredProfileFile(req.user.id, storedFilename)
        } catch (cleanupError) {
          console.error('Failed to clean up a profile upload:', cleanupError)
        }
      } else if (!profileUpdated) {
        await cleanupAfterError(req.file.path)
      }
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      next(error)
    }
  },
)

router.get('/photo', async (req, res, next) => {
  try {
    const [profiles] = await db.execute(
      'SELECT photo_filename FROM user_profiles WHERE user_id = ? LIMIT 1',
      [req.user.id],
    )
    const filename = profiles[0]?.photo_filename
    const filePath = getStoredFilePath(req.user.id, filename)
    if (!filename || !filePath) {
      return res.status(404).json({ error: 'Profile photo not found' })
    }
    const contents = await profileFiles.readProfileFile(req.user.id, filename, filePath)
    const extension = path.extname(filename)
    const mimeType = Object.entries(fileExtensions).find(([, ext]) => ext === extension)?.[0]
    if (!mimeType || !photoMimeTypes.has(mimeType)) {
      return res.status(404).json({ error: 'Profile photo not found' })
    }
    res.set('Cache-Control', 'private, max-age=300')
    res.set('X-Content-Type-Options', 'nosniff')
    res.type(mimeType).send(contents)
  } catch (error) {
    if (error.code === 'ENOENT' || error.name === 'NoSuchKey') {
      return res.status(404).json({ error: 'Profile photo not found' })
    }
    const setupError = getProfileMigrationError(error)
    if (setupError) return res.status(503).json({ error: setupError })
    next(error)
  }
})

router.delete('/photo', async (req, res, next) => {
  try {
    const [profiles] = await db.execute(
      'SELECT photo_filename FROM user_profiles WHERE user_id = ? LIMIT 1',
      [req.user.id],
    )
    const filename = profiles[0]?.photo_filename
    if (!filename) return res.status(404).json({ error: 'Profile photo not found' })
    await db.execute(
      'UPDATE user_profiles SET photo_filename = NULL WHERE user_id = ?',
      [req.user.id],
    )
    if (getStoredFilePath(req.user.id, filename)) {
      await removeStoredProfileFile(req.user.id, filename)
    }
    else console.error('Skipped deleting a profile photo with an invalid stored filename')
    res.json({ data: { message: 'Profile photo removed.' } })
  } catch (error) {
    const setupError = getProfileMigrationError(error)
    if (setupError) return res.status(503).json({ error: setupError })
    next(error)
  }
})

router.post(
  '/certificates',
  uploadCertificate.single('certificate'),
  handleUploadError,
  async (req, res, next) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a certificate file to upload.' })
    let storedFilename
    try {
      if (!await validateUploadedFile(req.file)) {
        return res.status(400).json({ error: 'The uploaded file does not match its file type.' })
      }
      storedFilename = getUploadedFilename(req.file)
      await profileFiles.storeProfileFile(req.user.id, storedFilename, req.file)
      const originalName = req.file.originalname.replaceAll('\\', '/')
      const displayName = [...path.basename(originalName)]
        .filter((character) => {
          const code = character.codePointAt(0)
          return code >= 0x20 && (code < 0x7f || code > 0x9f)
        })
        .join('')
        .slice(0, 255) || 'Certificate'
      const [result] = await db.execute(
        `INSERT INTO profile_certificates (user_id, display_name, stored_filename, mime_type)
         VALUES (?, ?, ?, ?)`,
        [req.user.id, displayName, storedFilename, req.file.mimetype],
      )
      res.status(201).json({
        data: {
          certificate: {
            id: String(result.insertId),
            name: displayName,
            mimeType: req.file.mimetype,
          },
        },
      })
    } catch (error) {
      if (storedFilename) {
        try {
          await removeStoredProfileFile(req.user.id, storedFilename)
        } catch (cleanupError) {
          console.error('Failed to clean up a profile upload:', cleanupError)
        }
      } else {
        await cleanupAfterError(req.file.path)
      }
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      next(error)
    }
  },
)

router.get(
  '/certificates/:id/file',
  param('id').isInt({ min: 1 }),
  validateRequest,
  async (req, res, next) => {
    try {
      const [certificates] = await db.execute(
        `SELECT display_name, stored_filename, mime_type
         FROM profile_certificates
         WHERE id = ? AND user_id = ?
         LIMIT 1`,
        [req.params.id, req.user.id],
      )
      const certificate = certificates[0]
      const filePath = getStoredFilePath(req.user.id, certificate?.stored_filename)
      if (!certificate || !filePath) {
        return res.status(404).json({ error: 'Certificate not found' })
      }
      const contents = await profileFiles.readProfileFile(
        req.user.id,
        certificate.stored_filename,
        filePath,
      )
      res.set('X-Content-Type-Options', 'nosniff')
      res.attachment(certificate.display_name)
      res.type(certificate.mime_type).send(contents)
    } catch (error) {
      if (error.code === 'ENOENT' || error.name === 'NoSuchKey') {
        return res.status(404).json({ error: 'Certificate not found' })
      }
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      next(error)
    }
  },
)

router.delete(
  '/certificates/:id',
  param('id').isInt({ min: 1 }),
  validateRequest,
  async (req, res, next) => {
    try {
      const [certificates] = await db.execute(
        `SELECT stored_filename
         FROM profile_certificates
         WHERE id = ? AND user_id = ?
         LIMIT 1`,
        [req.params.id, req.user.id],
      )
      const certificate = certificates[0]
      if (!certificate) return res.status(404).json({ error: 'Certificate not found' })
      await db.execute(
        'DELETE FROM profile_certificates WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.id],
      )
      if (getStoredFilePath(req.user.id, certificate.stored_filename)) {
        await removeStoredProfileFile(req.user.id, certificate.stored_filename)
      }
      else console.error('Skipped deleting a certificate with an invalid stored filename')
      res.json({ data: { message: 'Certificate removed.' } })
    } catch (error) {
      const setupError = getProfileMigrationError(error)
      if (setupError) return res.status(503).json({ error: setupError })
      next(error)
    }
  },
)

module.exports = router
