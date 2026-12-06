const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } = require('@aws-sdk/client-s3')
const request = require('supertest')
const db = require('../db')
const profileFiles = require('../services/profileFiles')
const { splitStatements } = require('../scripts/migrate')
const { syncProviderJobs } = require('../services/jobCatalogSync')
const { classifyJob } = require('../services/classifyJob')
const { runJobAlertDelivery } = require('../services/jobAlertDelivery')

process.env.JWT_SECRET = 'test-only-secret-that-is-never-used-outside-tests'
process.env.ADZUNA_ENABLED = 'false'
process.env.ARBEITNOW_ENABLED = 'false'
process.env.ARBEITNOW_TERMS_CONFIRMED = 'false'

const app = require('../server')

function sessionCookie(userId) {
  const token = jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET, { issuer: 'jobtrail' })
  return `jobtrail_session=${token}`
}

function configureResetEmail(t) {
  const keys = ['RESEND_API_KEY', 'EMAIL_FROM', 'APP_BASE_URL']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.RESEND_API_KEY = 're_test_key'
  process.env.EMAIL_FROM = 'JobTrail <no-reply@example.com>'
  process.env.APP_BASE_URL = 'http://localhost:5173'
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
}

function configureTwilio(t) {
  const keys = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_VERIFY_SERVICE_SID']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.TWILIO_ACCOUNT_SID = 'AC' + '1'.repeat(32)
  process.env.TWILIO_AUTH_TOKEN = 'test-twilio-auth-token'
  process.env.TWILIO_VERIFY_SERVICE_SID = 'VA' + '2'.repeat(32)
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
}

test('application records require an authenticated session', async () => {
  const response = await request(app)
    .get('/api/applications')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 401)
  assert.equal(response.body.error, 'Please log in to continue')
})

test('local Vite port 5175 is allowed during development', async () => {
  const response = await request(app)
    .get('/api/applications')
    .set('Origin', 'http://localhost:5175')

  assert.equal(response.status, 401)
  assert.equal(response.headers['access-control-allow-origin'], 'http://localhost:5175')
})

test('registration validates input before contacting the database', async () => {
  const response = await request(app)
    .post('/api/auth/register')
    .set('Origin', 'http://localhost:5173')
    .send({})

  assert.equal(response.status, 400)
  assert.equal(response.body.error, 'Please correct the highlighted fields')
  assert.deepEqual(
    response.body.details.map(({ field }) => field),
    ['name', 'email', 'password'],
  )
})

test('sign-in keeps the browser session active for 30 days', async (t) => {
  const password = 'correct horse battery staple'
  const user = {
    id: 8,
    name: 'Test User',
    email: 'person@example.com',
    password_hash: await bcrypt.hash(password, 12),
  }
  t.mock.method(db, 'execute', async () => [[user]])

  const response = await request(app)
    .post('/api/auth/login')
    .send({ email: user.email, password })

  assert.equal(response.status, 200)
  const sessionCookie = response.headers['set-cookie']
    .find((cookie) => cookie.startsWith('jobtrail_session='))
  assert.ok(sessionCookie)
  assert.match(sessionCookie, /Max-Age=2592000/)
  assert.match(sessionCookie, /HttpOnly/)
  const token = sessionCookie.split(';')[0].slice('jobtrail_session='.length)
  const payload = jwt.decode(token)
  assert.equal(payload.exp - payload.iat, 30 * 24 * 60 * 60)

  const currentUser = await request(app)
    .get('/api/auth/me')
    .set('Cookie', sessionCookie.split(';')[0])
  assert.equal(currentUser.status, 200)
  assert.equal(currentUser.body.data.user.id, String(user.id))
})

test('password reset reports missing email configuration before looking up an account', async (t) => {
  const keys = ['RESEND_API_KEY', 'EMAIL_FROM', 'APP_BASE_URL']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
  const database = t.mock.method(db, 'execute', async () => {
    throw new Error('The database should not be queried until email is configured')
  })

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'person@example.com' })

  assert.equal(response.status, 503)
  assert.match(response.body.error, /RESEND_API_KEY/)
  assert.equal(database.mock.callCount(), 0)
})

test('forgot password sends a one-hour reset link through Resend without revealing account existence', async (t) => {
  configureResetEmail(t)
  let insertedTokenHash
  const database = t.mock.method(db, 'execute', async (sql, parameters) => {
    if (sql.includes('SELECT id, email FROM users')) {
      return [[{ id: 42, email: 'person@example.com' }]]
    }
    if (sql.includes('INSERT INTO password_reset_tokens')) {
      insertedTokenHash = parameters[1]
      return [{ affectedRows: 1 }]
    }
    return [{ affectedRows: 1 }]
  })
  const emailRequest = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails')
    assert.equal(options.headers.Authorization, 'Bearer re_test_key')
    return new Response(null, { status: 200 })
  })

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'PERSON@example.com' })

  assert.equal(response.status, 202)
  assert.match(response.body.data.message, /If an account exists/)
  const email = JSON.parse(emailRequest.mock.calls[0].arguments[1].body)
  const resetLink = email.text.match(/http:\/\/localhost:5173\/reset-password\?token=([A-Za-z0-9_-]+)/)[0]
  const token = resetLink.split('token=')[1]
  assert.equal(email.to[0], 'person@example.com')
  assert.equal(insertedTokenHash, crypto.createHash('sha256').update(token).digest('hex'))
  assert.equal(database.mock.callCount(), 3)
})

test('forgot password returns the same confirmation for unknown accounts without sending email', async (t) => {
  configureResetEmail(t)
  t.mock.method(db, 'execute', async () => [[]])
  const emailRequest = t.mock.method(global, 'fetch', async () => {
    throw new Error('No email should be sent for unknown accounts')
  })

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'unknown@example.com' })

  assert.equal(response.status, 202)
  assert.match(response.body.data.message, /If an account exists/)
  assert.equal(emailRequest.mock.callCount(), 0)
})

test('forgot password revokes the token and reports a Resend delivery failure', async (t) => {
  configureResetEmail(t)
  t.mock.method(console, 'error', () => {})
  const deletedHashes = []
  t.mock.method(db, 'execute', async (sql, parameters) => {
    if (sql.includes('SELECT id, email FROM users')) {
      return [[{ id: 42, email: 'person@example.com' }]]
    }
    if (sql.includes('DELETE FROM password_reset_tokens WHERE token_hash')) {
      deletedHashes.push(parameters[0])
    }
    return [{ affectedRows: 1 }]
  })
  t.mock.method(global, 'fetch', async () => new Response(null, { status: 403 }))

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'person@example.com' })

  assert.equal(response.status, 502)
  assert.match(response.body.error, /Could not send a password reset email/)
  assert.match(deletedHashes[0], /^[a-f0-9]{64}$/)
})

test('reset password updates the hash and consumes all outstanding reset tokens', async (t) => {
  const rawToken = 'a'.repeat(43)
  const statements = []
  const connection = {
    beginTransaction: async () => { statements.push('begin') },
    execute: async (sql, parameters) => {
      statements.push(sql)
      if (sql.includes('SELECT id, user_id')) return [[{ id: 1, user_id: 7 }]]
      if (sql.includes('UPDATE users')) {
        connection.passwordHash = parameters[0]
        return [{ affectedRows: 1 }]
      }
      return [{ affectedRows: 1 }]
    },
    commit: async () => { statements.push('commit') },
    rollback: async () => { statements.push('rollback') },
    release: () => { statements.push('release') },
  }
  t.mock.method(db, 'getConnection', async () => connection)

  const response = await request(app)
    .post('/api/auth/reset-password')
    .send({ token: rawToken, password: 'a new secure password' })

  assert.equal(response.status, 200)
  assert.equal(await bcrypt.compare('a new secure password', connection.passwordHash), true)
  assert.match(statements[1], /expires_at > UTC_TIMESTAMP\(\)/)
  assert.match(statements[3], /UPDATE password_reset_tokens SET used_at/)
  assert.ok(statements.includes('commit'))
  assert.ok(statements.includes('release'))
})

test('reset password rejects expired or invalid tokens without changing the account', async (t) => {
  const statements = []
  const connection = {
    beginTransaction: async () => {},
    execute: async (sql) => {
      statements.push(sql)
      return [[]]
    },
    commit: async () => {},
    rollback: async () => { statements.push('rollback') },
    release: () => {},
  }
  t.mock.method(db, 'getConnection', async () => connection)

  const response = await request(app)
    .post('/api/auth/reset-password')
    .send({ token: 'b'.repeat(43), password: 'another secure password' })

  assert.equal(response.status, 400)
  assert.match(response.body.error, /invalid or has expired/)
  assert.equal(statements.length, 2)
  assert.ok(statements.includes('rollback'))
})

test('profile endpoints require an authenticated session', async (t) => {
  const database = t.mock.method(db, 'execute', async () => {
    throw new Error('The database should not be queried without a session')
  })

  const response = await request(app)
    .get('/api/profile')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 401)
  assert.equal(database.mock.callCount(), 0)
})

test('profile data and certificates are scoped to the signed-in user', async (t) => {
  const queries = []
  t.mock.method(db, 'execute', async (sql, parameters) => {
    queries.push({ sql, parameters })
    if (sql.includes('LEFT JOIN user_profiles')) {
      return [[{
        id: 21,
        name: 'Profile Owner',
        email: 'owner@example.com',
        phone: '5551234567',
        education: [{ institution: 'Example University' }],
        experience: [],
        internships: [],
        photo_filename: null,
      }]]
    }
    return [[{
      id: 9,
      display_name: 'Certificate.pdf',
      mime_type: 'application/pdf',
      created_at: '2026-03-01 10:00:00',
    }]]
  })

  const response = await request(app)
    .get('/api/profile')
    .set('Cookie', sessionCookie(21))

  assert.equal(response.status, 200)
  assert.equal(response.body.data.user.id, '21')
  assert.deepEqual(response.body.data.profile.education, [{ institution: 'Example University' }])
  assert.equal(response.body.data.certificates[0].name, 'Certificate.pdf')
  assert.ok(queries.every(({ parameters }) => parameters[0] === '21'))
})

test('profile updates validate required collections and persist only the session owner', async (t) => {
  const statements = []
  const database = t.mock.method(db, 'getConnection', async () => {
    const connection = {
      beginTransaction: async () => {},
      execute: async (sql, parameters) => {
        statements.push({ sql, parameters })
        return [{ affectedRows: 1 }]
      },
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
    }
    return connection
  })

  const invalidResponse = await request(app)
    .put('/api/profile')
    .set('Cookie', sessionCookie(21))
    .send({ name: 'Profile Owner' })
  assert.equal(invalidResponse.status, 400)
  assert.equal(database.mock.callCount(), 0)

  const response = await request(app)
    .put('/api/profile')
    .set('Cookie', sessionCookie(21))
    .send({
      name: 'New Name',
      phone: '+1 555 123 4567',
      education: [{ institution: 'Example University', degree: 'BS' }],
      experience: [],
      internships: [],
    })

  assert.equal(response.status, 200)
  assert.equal(response.body.data.user.name, 'New Name')
  assert.equal(database.mock.callCount(), 1)
  assert.deepEqual(statements[0].parameters, ['New Name', '21'])
  assert.equal(statements[1].parameters[0], '21')
  assert.match(statements[1].sql, /phone_verified_at = IF\(phone <=> VALUES\(phone\), phone_verified_at, NULL\)/)
})

test('profile photo upload rejects a fake image signature before database access', async (t) => {
  const uploadDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'jobtrail-profile-test-'))
  const previousDirectory = process.env.PROFILE_UPLOAD_DIR
  process.env.PROFILE_UPLOAD_DIR = uploadDirectory
  t.after(async () => {
    if (previousDirectory === undefined) delete process.env.PROFILE_UPLOAD_DIR
    else process.env.PROFILE_UPLOAD_DIR = previousDirectory
    await fs.rm(uploadDirectory, { recursive: true, force: true })
  })
  const database = t.mock.method(db, 'execute', async () => {
    throw new Error('Invalid image uploads must not reach the database')
  })

  const response = await request(app)
    .post('/api/profile/photo')
    .set('Cookie', sessionCookie(21))
    .attach('photo', Buffer.from('not an image'), {
      filename: 'profile.png',
      contentType: 'image/png',
    })

  assert.equal(response.status, 400)
  assert.match(response.body.error, /valid image/)
  assert.equal(database.mock.callCount(), 0)
  assert.deepEqual(await fs.readdir(path.join(uploadDirectory, '21')), [])
})

test('email confirmation consumes a single-use token and changes its owner email', async (t) => {
  const code = '012345'
  const email = 'new@example.com'
  const codeHash = crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${email}:${code}`).digest('hex')
  const statements = []
  const connection = {
    beginTransaction: async () => {},
    execute: async (sql, parameters) => {
      statements.push({ sql, parameters })
      if (sql.includes('SELECT id, user_id, new_email')) {
        assert.equal(parameters[0], codeHash)
        assert.equal(parameters[1], email)
        return [[{ id: 1, user_id: 21, new_email: 'new@example.com' }]]
      }
      return [{ affectedRows: 1 }]
    },
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  }
  t.mock.method(db, 'getConnection', async () => connection)

  const response = await request(app)
    .post('/api/profile/email-change/confirm')
    .send({ email, code })

  assert.equal(response.status, 200)
  assert.equal(response.body.data.email, 'new@example.com')
  assert.deepEqual(statements[1].parameters, ['new@example.com', 21])
  assert.match(statements[2].sql, /used_at = UTC_TIMESTAMP\(\)/)
})

test('email change requires the current password and emails a hashed one-time code', async (t) => {
  configureResetEmail(t)
  let insertedCodeHash
  const statements = []
  t.mock.method(bcrypt, 'compare', async (password, passwordHash) => {
    assert.equal(password, 'current password')
    assert.equal(passwordHash, 'stored-password-hash')
    return true
  })
  t.mock.method(db, 'execute', async (sql, parameters) => {
    statements.push(sql)
    if (sql.includes('SELECT id, email, password_hash')) {
      return [[{
        id: 21,
        email: 'old@example.com',
        password_hash: 'stored-password-hash',
      }]]
    }
    if (sql.includes('SELECT id FROM users')) return [[]]
    if (sql.includes('INSERT INTO profile_email_change_tokens')) insertedCodeHash = parameters[2]
    return [{ affectedRows: 1 }]
  })
  const emailRequest = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails')
    assert.equal(options.headers.Authorization, 'Bearer re_test_key')
    return new Response(null, { status: 200, headers: { 'Content-Type': 'application/json' } })
  })

  const response = await request(app)
    .post('/api/profile/email-change')
    .set('Cookie', sessionCookie(21))
    .send({
      email: 'NEW@example.com',
      currentPassword: 'current password',
    })

  assert.equal(response.status, 202)
  assert.match(response.body.data.message, /6-digit verification code/)
  const email = JSON.parse(emailRequest.mock.calls[0].arguments[1].body)
  const code = email.text.match(/verification code is: (\d{6})/)[1]
  assert.equal(email.to[0], 'new@example.com')
  assert.match(email.text, /http:\/\/localhost:5173\/verify-email-change/)
  assert.equal(
    insertedCodeHash,
    crypto.createHmac('sha256', process.env.JWT_SECRET).update(`new@example.com:${code}`).digest('hex'),
  )
  assert.match(statements[3], /INTERVAL 10 MINUTE/)
  assert.equal(statements.length, 4)
})

test('phone verification sends SMS through Twilio Verify to the saved E.164 number', async (t) => {
  configureTwilio(t)
  const database = t.mock.method(db, 'execute', async (sql, parameters) => {
    assert.match(sql, /SELECT phone, phone_verified_at/)
    assert.deepEqual(parameters, ['21'])
    return [[{ phone: '+1 (415) 555-2671', phone_verified_at: null }]]
  })
  const twilio = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, `https://verify.twilio.com/v2/Services/${process.env.TWILIO_VERIFY_SERVICE_SID}/Verifications`)
    assert.equal(
      options.headers.Authorization,
      `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`,
    )
    const body = new URLSearchParams(options.body)
    assert.equal(body.get('To'), '+14155552671')
    assert.equal(body.get('Channel'), 'sms')
    return new Response(JSON.stringify({ status: 'pending' }), { status: 201 })
  })

  const response = await request(app)
    .post('/api/profile/phone-verification')
    .set('Cookie', sessionCookie(21))

  assert.equal(response.status, 202)
  assert.match(response.body.data.message, /\+14155552671/)
  assert.equal(database.mock.callCount(), 1)
  assert.equal(twilio.mock.callCount(), 1)
})

test('phone verification marks the owner phone verified only after Twilio approves the code', async (t) => {
  configureTwilio(t)
  const statements = []
  t.mock.method(db, 'execute', async (sql, parameters) => {
    statements.push({ sql, parameters })
    if (sql.includes('SELECT phone, phone_verified_at')) {
      return [[{ phone: '+14155552671', phone_verified_at: null }]]
    }
    return [{ affectedRows: 1 }]
  })
  const twilio = t.mock.method(global, 'fetch', async (url, options) => {
    assert.match(url, /\/VerificationCheck$/)
    const body = new URLSearchParams(options.body)
    assert.equal(body.get('To'), '+14155552671')
    assert.equal(body.get('Code'), '012345')
    return new Response(JSON.stringify({ status: 'approved' }), { status: 200 })
  })

  const response = await request(app)
    .post('/api/profile/phone-verification/confirm')
    .set('Cookie', sessionCookie(21))
    .send({ code: '012345' })

  assert.equal(response.status, 200)
  assert.equal(response.body.data.phoneVerified, true)
  assert.match(statements[1].sql, /phone_verified_at = UTC_TIMESTAMP\(\)/)
  assert.deepEqual(statements[1].parameters, ['21', '+14155552671'])
  assert.equal(twilio.mock.callCount(), 1)
})

test('phone verification reports missing Twilio configuration without database access', async (t) => {
  const keys = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_VERIFY_SERVICE_SID']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
  const database = t.mock.method(db, 'execute', async () => {
    throw new Error('The database should not be queried when Twilio is not configured')
  })

  const response = await request(app)
    .post('/api/profile/phone-verification')
    .set('Cookie', sessionCookie(21))

  assert.equal(response.status, 503)
  assert.match(response.body.error, /TWILIO_ACCOUNT_SID/)
  assert.equal(database.mock.callCount(), 0)
})

test('requests from unconfigured origins are rejected', async () => {
  const response = await request(app)
    .get('/api/applications')
    .set('Origin', 'https://untrusted.example')

  assert.equal(response.status, 403)
  assert.equal(response.body.error, 'Request origin is not allowed')
})

test('job taxonomy exposes unique hierarchical categories and common filters', async () => {
  const response = await request(app)
    .get('/api/jobs/categories')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  assert.equal(response.body.data.defaults.country.code, 'IN')
  assert.ok(response.body.data.defaults.experienceLevels.includes('Freshers'))
  assert.ok(response.body.data.defaults.employmentTypes.includes('Apprenticeship'))

  const taxonomyItems = response.body.data.industries.flatMap((industry) => [
    industry,
    ...industry.subcategories,
  ])
  const taxonomyIds = taxonomyItems.map((item) => item.id)
  assert.equal(new Set(taxonomyIds).size, taxonomyIds.length)
  assert.ok(taxonomyItems.every((item) => item.name && item.keywords))
  assert.ok(response.body.data.industries.every((industry) => (
    industry.skills.length > 0 &&
    industry.qualifications.length > 0 &&
    industry.subcategories.every((subcategory) => subcategory.jobTitles.length > 0)
  )))
})

test('job classifier maps clear titles and leaves ambiguous roles unclassified', () => {
  const frontend = classifyJob({ title: 'Frontend Developer', tags: ['React'] })
  assert.equal(frontend.industryId, 'it-software')
  assert.equal(frontend.subcategoryId, 'frontend-react')
  assert.equal(frontend.confidence, 'high')

  const ambiguous = classifyJob({ title: 'Process Engineer' })
  assert.equal(ambiguous.industryId, null)
  assert.equal(ambiguous.subcategoryId, null)
})

test('job search returns Remotive listings and caches the provider feed', async (t) => {
  let providerCalls = 0
  t.mock.method(db, 'execute', async (sql) => {
    assert.match(sql, /WHERE status = 'active'/)
    if (sql.includes('FROM job_catalog')) return [[]]
    return [[
      {
        source: 'Example Recruiter',
        external_id: 'role-1',
        company: 'Recruiter Co',
        role: 'Recruiter-sourced role',
        location: 'Remote',
        salary: null,
        description: 'Role sent by recruiter',
        category: 'Engineering',
        job_type: 'Full time',
        tags: '["API"]',
        application_url: 'https://jobs.example.com/role-1',
        published_at: null,
      },
    ]]
  })
  t.mock.method(global, 'fetch', async (url) => {
    providerCalls += 1
    assert.equal(url, 'https://remotive.com/api/remote-jobs')
    return new Response(JSON.stringify({
      jobs: [
        {
          id: 123,
          title: 'Frontend Engineer',
          company_name: 'Example Co',
          url: 'https://remotive.com/remote-jobs/software-dev/frontend-engineer-123',
          category: 'Software Development',
          tags: ['React'],
          candidate_required_location: 'Worldwide',
          job_type: 'Full-time',
          salary: '$100,000',
          publication_date: '2026-12-01T10:00:00',
          description: '<p>Build accessible products</p>',
        },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })

  const response = await request(app)
    .get('/api/jobs/search?limit=10')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  assert.deepEqual(response.body.data.sources, ['Example Recruiter', 'Remotive'])
  assert.equal(response.body.data.total, 2)
  assert.equal(response.body.data.jobs.find((job) => job.source === 'Remotive').company, 'Example Co')
  assert.deepEqual(response.body.data.warnings, [])
  assert.equal(providerCalls, 1)

  const cachedResponse = await request(app)
    .get('/api/jobs/search?search=recruiter')
    .set('Origin', 'http://localhost:5173')
  assert.equal(cachedResponse.status, 200)
  assert.equal(cachedResponse.body.data.total, 1)
  assert.equal(cachedResponse.body.data.jobs[0].source, 'Example Recruiter')
  assert.equal(providerCalls, 1)
})

test('Arbeitnow remains unavailable unless its terms are explicitly confirmed', async (t) => {
  const keys = ['ARBEITNOW_ENABLED', 'ARBEITNOW_TERMS_CONFIRMED']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.ARBEITNOW_ENABLED = 'true'
  process.env.ARBEITNOW_TERMS_CONFIRMED = 'false'
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })

  t.mock.method(db, 'execute', async () => [[]])
  const providerRequest = t.mock.method(global, 'fetch', async () => {
    throw new Error('The provider must not be called without terms confirmation')
  })
  const response = await request(app)
    .get('/api/jobs/search')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  assert.ok(response.body.data.warnings.some((warning) => (
    /Arbeitnow listings are temporarily unavailable/.test(warning)
  )))
  assert.ok(response.body.data.jobs.some((job) => job.source === 'Remotive'))
  assert.equal(providerRequest.mock.callCount(), 0)
})

test('Arbeitnow normalizes provider listings as unverified', async (t) => {
  const keys = ['ARBEITNOW_ENABLED', 'ARBEITNOW_TERMS_CONFIRMED']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.ARBEITNOW_ENABLED = 'true'
  process.env.ARBEITNOW_TERMS_CONFIRMED = 'true'
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })

  t.mock.method(db, 'execute', async () => [[]])
  const providerRequest = t.mock.method(global, 'fetch', async (url) => {
    assert.equal(String(url), 'https://www.arbeitnow.com/api/job-board-api')
    return new Response(JSON.stringify({
      data: [{
        slug: 'engineer-1',
        title: 'Process Engineer',
        company_name: 'Example Process Co',
        description: '<p>Process design and improvement</p>',
        remote: true,
        url: 'https://www.arbeitnow.com/jobs/companies/example/engineer-1',
        tags: ['process engineering'],
        job_types: [],
        location: 'Germany',
        created_at: 1796194518,
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })

  const response = await request(app)
    .get('/api/jobs/search')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  const job = response.body.data.jobs.find((listing) => listing.source === 'Arbeitnow')
  assert.equal(job.title, 'Process Engineer')
  assert.equal(job.jobType, 'Remote')
  assert.equal(job.verificationStatus, 'unverified')
  assert.ok(job.lastFetchedAt)
  assert.equal(providerRequest.mock.callCount(), 1)
})

test('Adzuna search uses server credentials and normalizes source records', async (t) => {
  const keys = ['ADZUNA_ENABLED', 'ADZUNA_APP_ID', 'ADZUNA_APP_KEY', 'ADZUNA_COUNTRY']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.ADZUNA_ENABLED = 'true'
  process.env.ADZUNA_APP_ID = 'test-app-id'
  process.env.ADZUNA_APP_KEY = 'test-app-key'
  process.env.ADZUNA_COUNTRY = 'in'
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })

  t.mock.method(db, 'execute', async () => [[]])
  const providerRequest = t.mock.method(global, 'fetch', async (input) => {
    const url = new URL(String(input))
    assert.equal(url.hostname, 'api.adzuna.com')
    assert.equal(url.pathname, '/v1/api/jobs/in/search/1')
    assert.equal(url.searchParams.get('what'), 'engineer')
    assert.equal(url.searchParams.get('app_id'), 'test-app-id')
    assert.equal(url.searchParams.get('app_key'), 'test-app-key')
    return new Response(JSON.stringify({
      results: [{
        id: 'adzuna-1',
        title: 'Data Engineer',
        company: { display_name: 'Example Data Co' },
        redirect_url: 'https://www.adzuna.com/jobs/land/ad/adzuna-1',
        category: { label: 'IT Jobs' },
        location: { display_name: 'Bengaluru' },
        contract_time: 'full_time',
        contract_type: 'permanent',
        salary_min: 700000,
        salary_max: 900000,
        created: '2026-12-01T10:00:00Z',
        description: 'Build data pipelines',
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })

  const response = await request(app)
    .get('/api/jobs/search?search=engineer')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  const job = response.body.data.jobs.find((listing) => listing.source === 'Adzuna')
  assert.equal(job.title, 'Data Engineer')
  assert.equal(job.salary, 'INR 700,000–900,000')
  assert.equal(job.salaryCurrency, 'INR')
  assert.equal(job.verificationStatus, 'unverified')
  assert.equal(JSON.stringify(response.body).includes('test-app-key'), false)
  assert.equal(providerRequest.mock.callCount(), 1)

  const cachedResponse = await request(app)
    .get('/api/jobs/search?search=engineer')
    .set('Origin', 'http://localhost:5173')
  assert.equal(cachedResponse.status, 200)
  assert.ok(cachedResponse.body.data.jobs.some((listing) => listing.id === job.id))
  assert.equal(providerRequest.mock.callCount(), 1)
})

test('job search validates query parameters before calling the provider', async (t) => {
  const fetchMock = t.mock.method(global, 'fetch', async () => {
    throw new Error('The provider should not be called for invalid queries')
  })

  const response = await request(app)
    .get('/api/jobs/search?limit=101')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 400)
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('job search still serves Remotive listings when the recruiter migration is missing', async (t) => {
  t.mock.method(db, 'execute', async (sql) => {
    const table = sql.includes('FROM job_catalog') ? 'job_catalog' : 'job_listings'
    const error = new Error(`Table 'jobtrail.${table}' doesn't exist`)
    error.code = 'ER_NO_SUCH_TABLE'
    throw error
  })
  const providerRequest = t.mock.method(global, 'fetch', async () => {
    throw new Error('The cached provider feed should be used')
  })

  const response = await request(app)
    .get('/api/jobs/search')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  assert.equal(response.body.data.jobs[0].source, 'Remotive')
  assert.equal(response.body.data.jobs[0].company, 'Example Co')
  assert.match(response.body.data.warnings[0], /002_job_listings\.sql/)
  assert.ok(response.body.data.warnings.some((warning) => /006_job_catalog\.sql/.test(warning)))
  assert.equal(providerRequest.mock.callCount(), 0)
})

test('job search returns listings from the persistent provider catalog', async (t) => {
  const savedJob = {
    source: 'Adzuna',
    external_id: 'catalog-123',
    title: 'Catalog Data Engineer',
    company: 'Persistent Data Co',
    location: 'Bengaluru',
    job_type: 'Full time',
    salary: 'INR 700,000–900,000',
    salary_min: '700000.00',
    salary_max: '900000.00',
    salary_currency: 'INR',
    description: 'Build data pipelines',
    category: 'IT Jobs',
    tags: '["SQL","Python"]',
    application_url: 'https://www.adzuna.com/jobs/land/ad/catalog-123',
    published_at: '2026-12-01 10:00:00',
    verification_status: 'unverified',
    last_fetched_at: '2026-12-02 12:00:00',
  }
  t.mock.method(db, 'execute', async (sql) => (
    sql.includes('FROM job_catalog') ? [[savedJob]] : [[]]
  ))
  t.mock.method(global, 'fetch', async () => {
    throw new Error('The saved listing should survive a provider outage')
  })

  const response = await request(app)
    .get('/api/jobs/search?search=catalog')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  assert.equal(response.body.data.jobs.length, 1)
  assert.equal(response.body.data.jobs[0].id, 'Adzuna:catalog-123')
  assert.equal(response.body.data.jobs[0].lastFetchedAt, '2026-12-02 12:00:00')
  assert.deepEqual(response.body.data.jobs[0].tags, ['SQL', 'Python'])
})

test('job search removes duplicate source records by canonical application URL', async (t) => {
  const duplicate = {
    source: 'Partner Feed',
    external_id: 'copy-123',
    title: 'Frontend Engineer',
    company: 'Example Co',
    location: 'Worldwide',
    job_type: 'Full-time',
    salary: '$100,000',
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    description: 'Build accessible products',
    category: 'Software Development',
    industry_id: null,
    subcategory_id: null,
    classification_confidence: null,
    tags: '["React"]',
    application_url: 'https://remotive.com/remote-jobs/software-dev/frontend-engineer-123/?utm_source=jobtrail',
    published_at: '2026-12-01 10:00:00',
    verification_status: 'unverified',
    last_fetched_at: '2026-12-02 12:00:00',
  }
  t.mock.method(db, 'execute', async (sql) => (
    sql.includes('FROM job_catalog') ? [[duplicate]] : [[]]
  ))
  const providerRequest = t.mock.method(global, 'fetch', async () => {
    throw new Error('The Remotive fixture should still be cached')
  })

  const response = await request(app)
    .get('/api/jobs/search?search=frontend')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  assert.equal(response.body.data.jobs.length, 1)
  assert.equal(providerRequest.mock.callCount(), 0)
})

test('job search filters and paginates persistent listings by taxonomy IDs', async (t) => {
  const savedJobs = ['pagination-1', 'pagination-2'].map((externalId) => ({
    source: 'Catalog',
    external_id: externalId,
    title: `Pagination role ${externalId}`,
    company: 'Catalog Co',
    location: 'Remote',
    job_type: 'Full time',
    salary: null,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    description: 'Pagination test listing',
    category: 'Software Development',
    industry_id: 'it-software',
    subcategory_id: 'frontend-react',
    classification_confidence: 'high',
    tags: '[]',
    application_url: `https://jobs.example.com/${externalId}`,
    published_at: null,
    verification_status: 'unverified',
    last_fetched_at: '2026-12-02 12:00:00',
  }))
  t.mock.method(db, 'execute', async (sql) => (
    sql.includes('FROM job_catalog') ? [savedJobs] : [[]]
  ))
  t.mock.method(global, 'fetch', async () => {
    throw new Error('The saved catalog listings should suffice')
  })

  const response = await request(app)
    .get('/api/jobs/search?search=pagination&industryId=it-software&subcategoryId=frontend-react&limit=1&offset=1')
    .set('Origin', 'http://localhost:5173')

  assert.equal(response.status, 200)
  assert.equal(response.body.data.jobs.length, 1)
  assert.equal(response.body.data.jobs[0].id, 'Catalog:pagination-2')
  assert.deepEqual(response.body.data.pagination, {
    limit: 1,
    offset: 1,
    total: 2,
    hasNext: false,
  })
})

test('catalog sync upserts successful providers while reporting partial failures', async (t) => {
  const queries = []
  const writes = []
  const connection = {
    async query(sql, parameters) {
      queries.push({ sql, parameters })
      return [[{ acquired: 1 }], []]
    },
    release() {},
  }
  t.mock.method(db, 'getConnection', async () => connection)
  t.mock.method(db, 'execute', async (sql, parameters) => {
    if (sql.startsWith('SELECT 1 FROM job_catalog')) return [[]]
    writes.push({ sql, parameters })
    return [{ affectedRows: 1 }]
  })
  const providerError = t.mock.method(console, 'error', () => {})

  const result = await syncProviderJobs([
    {
      name: 'Adzuna',
      async getJobs() {
        return [{
          id: 'Adzuna:sync-123',
          source: 'Adzuna',
          title: 'Systems Engineer',
          company: 'Catalog Co',
          url: 'https://www.adzuna.com/jobs/land/ad/sync-123',
          tags: ['Linux'],
          publishedAt: '2026-12-01T10:00:00Z',
          lastFetchedAt: '2026-12-02T12:00:00Z',
          verificationStatus: 'unverified',
        }]
      },
    },
    {
      name: 'Optional provider',
      async getJobs() {
        throw new Error('upstream unavailable')
      },
    },
  ])

  assert.deepEqual(result, {
    skipped: false,
    providers: 1,
    jobs: 1,
    failedProviders: ['Optional provider'],
  })
  assert.equal(providerError.mock.callCount(), 1)
  assert.equal(queries.length, 2)
  assert.match(writes[0].sql, /INSERT INTO job_catalog/)
  assert.ok(writes[0].parameters.includes('Adzuna'))
  assert.ok(writes[0].parameters.includes('sync-123'))
  assert.ok(writes[0].parameters.includes('["Linux"]'))
})

test('job alerts are authenticated, validated, and scoped to their owner', async (t) => {
  const statements = []
  t.mock.method(db, 'execute', async (sql, parameters) => {
    statements.push({ sql, parameters })
    if (sql.startsWith('INSERT INTO job_alerts')) return [{ insertId: 31 }]
    if (sql.includes('WHERE id = ? AND user_id = ?')) {
      return [[{
        id: 31,
        user_id: 21,
        name: 'Frontend roles',
        search_term: 'React',
        industry_id: 'it-software',
        subcategory_id: 'frontend-react',
        employment_type: null,
        location: null,
        frequency: 'daily',
        is_active: 1,
      }]]
    }
    return [[]]
  })

  const unauthenticated = await request(app)
    .get('/api/job-alerts')
    .set('Origin', 'http://localhost:5173')
  assert.equal(unauthenticated.status, 401)

  const invalid = await request(app)
    .post('/api/job-alerts')
    .set('Cookie', sessionCookie(21))
    .send({ name: 'Bad category', industryId: 'finance', subcategoryId: 'frontend-react' })
  assert.equal(invalid.status, 400)
  assert.equal(statements.length, 0)

  const created = await request(app)
    .post('/api/job-alerts')
    .set('Cookie', sessionCookie(21))
    .send({
      name: 'Frontend roles',
      searchTerm: 'React',
      industryId: 'it-software',
      subcategoryId: 'frontend-react',
      frequency: 'daily',
    })
  assert.equal(created.status, 201)
  assert.equal(statements[0].parameters[0], '21')
  assert.equal(created.body.data.alert.user_id, 21)

  const listed = await request(app)
    .get('/api/job-alerts')
    .set('Cookie', sessionCookie(22))
  assert.equal(listed.status, 200)
  assert.deepEqual(statements.at(-1).parameters, ['22'])
})

test('admin job review checks database role and records review changes', async (t) => {
  let role = 'user'
  const database = t.mock.method(db, 'execute', async (sql) => {
    assert.match(sql, /SELECT role FROM users/)
    return [[{ role }]]
  })
  const denied = await request(app)
    .get('/api/admin/jobs')
    .set('Cookie', sessionCookie(21))
  assert.equal(denied.status, 403)
  assert.equal(database.mock.callCount(), 1)

  role = 'admin'
  const audit = []
  const connection = {
    async beginTransaction() {},
    async execute(sql, parameters) {
      audit.push({ sql, parameters })
      if (sql.includes('FOR UPDATE')) {
        return [[{ id: 44, status: 'active', verification_status: 'unverified' }]]
      }
      return [{ affectedRows: 1 }]
    },
    async commit() {},
    async rollback() {},
    release() {},
  }
  t.mock.method(db, 'getConnection', async () => connection)

  const reviewed = await request(app)
    .patch('/api/admin/jobs/44')
    .set('Cookie', sessionCookie(9))
    .send({ verificationStatus: 'verified' })

  assert.equal(reviewed.status, 200)
  assert.equal(reviewed.body.data.job.verification_status, 'verified')
  assert.match(audit[2].sql, /admin_job_review_log/)
  assert.deepEqual(audit[2].parameters.slice(0, 2), ['9', '44'])
})

test('job alert digest emails escape listing content and record delivery IDs', async (t) => {
  configureResetEmail(t)
  const executed = []
  t.mock.method(db, 'execute', async (sql, parameters) => {
    executed.push({ sql, parameters })
    if (sql.startsWith('SELECT a.id')) {
      return [[{
        id: 8,
        name: 'Engineering alerts',
        search_term: 'engineer',
        industry_id: null,
        subcategory_id: null,
        employment_type: null,
        location: null,
        frequency: 'daily',
        email: 'person@example.com',
        created_at: '2026-12-01 10:00:00',
      }]]
    }
    if (sql.includes('FROM job_catalog j')) {
      return [[{
        id: 90,
        title: '<script>Engineer</script>',
        company: 'A & B',
        location: 'Remote',
        application_url: 'https://jobs.example.com/role',
      }]]
    }
    return [{ affectedRows: 1 }]
  })
  const connection = {
    async query() {
      return [[{ acquired: 1 }], []]
    },
    release() {},
  }
  t.mock.method(db, 'getConnection', async () => connection)
  const emailRequest = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails')
    const payload = JSON.parse(options.body)
    assert.match(payload.html, /&lt;script&gt;Engineer&lt;\/script&gt;/)
    assert.match(payload.html, /A &amp; B/)
    assert.doesNotMatch(payload.html, /<script>/)
    return new Response(null, { status: 200 })
  })

  const result = await runJobAlertDelivery()
  assert.deepEqual(result, { skipped: false, alerts: 1, deliveries: 1 })
  assert.equal(emailRequest.mock.callCount(), 1)
  assert.ok(executed.some(({ sql }) => sql.startsWith('INSERT IGNORE INTO job_alert_deliveries')))
})

test('signed recruiter webhooks upsert jobs for immediate listing updates', async (t) => {
  const secret = 'test-job-webhook-secret-that-is-long-enough'
  const previousSecret = process.env.JOB_WEBHOOK_SECRET
  process.env.JOB_WEBHOOK_SECRET = secret
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JOB_WEBHOOK_SECRET
    else process.env.JOB_WEBHOOK_SECRET = previousSecret
  })

  const database = t.mock.method(db, 'execute', async () => [{ affectedRows: 1 }])
  const body = JSON.stringify({
    event: 'job.upserted',
    job: {
      id: 'recruiter-123',
      source: 'Example Recruiter',
      title: 'Platform Engineer',
      company: 'Example Co',
      applicationUrl: 'https://jobs.example.com/platform-engineer',
      description: 'Build reliable systems',
      tags: ['Node.js', 'API'],
      updatedAt: '2026-12-02T10:00:00Z',
    },
  })
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex')

  const response = await request(app)
    .post('/api/jobs/webhook')
    .set('Content-Type', 'application/json')
    .set('X-JobTrail-Signature', `sha256=${signature}`)
    .send(body)

  assert.equal(response.status, 202)
  assert.equal(response.body.data.accepted, true)
  assert.match(database.mock.calls[0].arguments[0], /ON DUPLICATE KEY UPDATE/)
})

test('recruiter webhooks reject invalid signatures without writing jobs', async (t) => {
  const previousSecret = process.env.JOB_WEBHOOK_SECRET
  process.env.JOB_WEBHOOK_SECRET = 'test-job-webhook-secret-that-is-long-enough'
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JOB_WEBHOOK_SECRET
    else process.env.JOB_WEBHOOK_SECRET = previousSecret
  })
  const database = t.mock.method(db, 'execute', async () => [{ affectedRows: 1 }])

  const response = await request(app)
    .post('/api/jobs/webhook')
    .set('X-JobTrail-Signature', `sha256=${'0'.repeat(64)}`)
    .send({ event: 'job.closed', job: { id: 'recruiter-123' } })

  assert.equal(response.status, 401)
  assert.equal(database.mock.callCount(), 0)
})

test('profile files use private R2 objects when remote storage is configured', async (t) => {
  const keys = ['PROFILE_STORAGE', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.PROFILE_STORAGE = 'r2'
  process.env.R2_ACCOUNT_ID = 'test-account'
  process.env.R2_ACCESS_KEY_ID = 'test-access-key'
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key'
  process.env.R2_BUCKET = 'jobtrail-private'
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })

  const commands = []
  t.mock.method(S3Client.prototype, 'send', async (command) => {
    commands.push(command)
    if (command instanceof GetObjectCommand) {
      return { Body: { transformToByteArray: async () => Buffer.from('private file') } }
    }
    return {}
  })
  const filename = '550e8400-e29b-41d4-a716-446655440000.pdf'
  const file = { buffer: Buffer.from('%PDF-1.7'), mimetype: 'application/pdf' }

  assert.equal(profileFiles.isRemoteStorageEnabled(), true)
  await profileFiles.storeProfileFile('21', filename, file)
  const contents = await profileFiles.readProfileFile('21', filename, '/unused')
  await profileFiles.removeProfileFile('21', filename, '/unused')

  assert.equal(contents.toString(), 'private file')
  assert.equal(commands.length, 3)
  assert.ok(commands[0] instanceof PutObjectCommand)
  assert.equal(commands[0].input.Bucket, 'jobtrail-private')
  assert.equal(commands[0].input.Key, 'profiles/21/550e8400-e29b-41d4-a716-446655440000.pdf')
  assert.equal(commands[0].input.Body, file.buffer)
  assert.ok(commands[1] instanceof GetObjectCommand)
  assert.ok(commands[2] instanceof DeleteObjectCommand)
})

test('migration runner removes database selection and splits SQL statements', () => {
  assert.deepEqual(
    splitStatements('USE `jobtrail`;\n\nCREATE TABLE users (id INT);\nALTER TABLE users ADD COLUMN role INT;'),
    ['CREATE TABLE users (id INT)', 'ALTER TABLE users ADD COLUMN role INT'],
  )
  assert.throws(
    () => splitStatements('CREATE TABLE users (id INT);\nUSE other_database;'),
    /unsupported database selection/,
  )
})
