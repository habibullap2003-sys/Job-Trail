const express = require('express')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const helmet = require('helmet')
require('dotenv').config()

if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32 ||
  process.env.JWT_SECRET.startsWith('replace_with_')
) {
  throw new Error('Set JWT_SECRET in backend/.env to a random value of at least 32 characters')
}

const app = express()

const clientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://localhost:5174')
  .split(',')
  .map((origin) => origin.trim())

function isAllowedOrigin(origin) {
  const isLocalViteOrigin =
    process.env.NODE_ENV !== 'production' &&
    /^http:\/\/(localhost|127\.0\.0\.1):517[0-9]$/.test(origin)
  return clientOrigins.includes(origin) || isLocalViteOrigin
}

app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || isAllowedOrigin(origin))
  },
  credentials: true,
}))
app.use(cookieParser())
app.use(express.json({
  limit: '100kb',
  verify(req, res, buffer) {
    req.rawBody = Buffer.from(buffer)
  },
}))
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {}
  next()
})
app.use('/api', (req, res, next) => {
  const origin = req.get('Origin')
  if (origin && !isAllowedOrigin(origin)) {
    return res.status(403).json({ error: 'Request origin is not allowed' })
  }
  next()
})

app.use('/api/auth', require('./routes/auth'))
app.use('/api/applications', require('./routes/applications'))
app.use('/api/jobs', require('./routes/jobs'))
app.use('/api/job-alerts', require('./routes/jobAlerts'))
app.use('/api/admin', require('./routes/admin'))
app.use('/api/profile', require('./routes/profile'))

app.get('/', (req, res) => {
  res.send('JobTrail API is running!')
})

app.use((req, res) => {
  res.status(404).json({ error: 'Resource not found' })
})

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  console.error('Request failed:', error)
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body must contain valid JSON' })
  }
  res.status(500).json({ error: 'An unexpected server error occurred' })
})

const port = Number(process.env.PORT || 5001)
if (require.main === module) {
  app.listen(port, () => {
    console.log(`Server running on port ${port}`)
    require('./services/jobCatalogSync').startJobCatalogSync()
    require('./services/jobAlertDelivery').startJobAlertDelivery()
  })
}

module.exports = app
