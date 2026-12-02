const jwt = require('jsonwebtoken')

const COOKIE_NAME = 'jobtrail_session'
const SESSION_DURATION = '30d'
const SESSION_MAX_AGE = 30 * 24 * 60 * 60 * 1000

function getJwtSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < 32 || secret.startsWith('replace_with_')) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters')
  }
  return secret
}

function authenticate(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME]
  if (!token) {
    return res.status(401).json({ error: 'Please log in to continue' })
  }

  try {
    const payload = jwt.verify(token, getJwtSecret(), { issuer: 'jobtrail' })
    if (typeof payload.sub !== 'string') {
      return res.status(401).json({ error: 'Your session is invalid or has expired' })
    }
    req.user = { id: payload.sub }
    next()
  } catch (error) {
    if (error.message.startsWith('JWT_SECRET')) return next(error)
    res.clearCookie(COOKIE_NAME, cookieOptions())
    res.status(401).json({ error: 'Your session is invalid or has expired' })
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  }
}

function setSessionCookie(res, userId) {
  const token = jwt.sign({ sub: String(userId) }, getJwtSecret(), {
    expiresIn: SESSION_DURATION,
    issuer: 'jobtrail',
  })
  res.cookie(COOKIE_NAME, token, {
    ...cookieOptions(),
    maxAge: SESSION_MAX_AGE,
  })
}

module.exports = { authenticate, COOKIE_NAME, cookieOptions, setSessionCookie }
