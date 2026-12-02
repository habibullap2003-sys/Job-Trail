const express = require('express')
const crypto = require('node:crypto')
const { body, query } = require('express-validator')
const db = require('../db')
const validateRequest = require('../utils/validateRequest')
const jobTaxonomy = require('../../shared/job-taxonomy.json')
const { getEnabledProviders } = require('../providers')
const { classifyJob } = require('../services/classifyJob')

const router = express.Router()
const webhookEvents = ['job.upserted', 'job.closed']
const recruiterListingsWarning =
  'Recruiter postings are unavailable until backend/migrations/002_job_listings.sql is applied with CREATE TABLE permission. Public Remotive jobs are still shown.'
const recruiterListingsSetupError =
  'Recruiter listings are not initialized. Apply backend/migrations/002_job_listings.sql with a database account allowed to create tables.'

function isListingsTableMissing(error) {
  return error.code === 'ER_NO_SUCH_TABLE' && error.message.includes('job_listings')
}

function verifyWebhookSignature(req, res, next) {
  const secret = process.env.JOB_WEBHOOK_SECRET
  if (!secret || secret.length < 32) {
    return res.status(503).json({ error: 'Recruiter job updates are not configured on this server' })
  }

  const signature = req.get('X-JobTrail-Signature') || ''
  const suppliedHex = signature.startsWith('sha256=') ? signature.slice(7) : ''
  if (!/^[\da-f]{64}$/i.test(suppliedHex) || !req.rawBody) {
    return res.status(401).json({ error: 'Invalid webhook signature' })
  }

  const expected = crypto.createHmac('sha256', secret).update(req.rawBody).digest()
  const supplied = Buffer.from(suppliedHex, 'hex')
  if (!crypto.timingSafeEqual(expected, supplied)) {
    return res.status(401).json({ error: 'Invalid webhook signature' })
  }

  next()
}

function tagsFromRow(tags) {
  if (Array.isArray(tags)) return tags.filter((tag) => typeof tag === 'string')
  if (typeof tags !== 'string') return []
  const parsed = JSON.parse(tags)
  return Array.isArray(parsed) ? parsed.filter((tag) => typeof tag === 'string') : []
}

function recruiterJobFromRow(job) {
  return {
    id: `${job.source}:${job.external_id}`,
    source: job.source,
    title: job.role,
    company: job.company,
    url: job.application_url,
    category: job.category || '',
    tags: tagsFromRow(job.tags),
    location: job.location || '',
    jobType: job.job_type || '',
    salary: job.salary || '',
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: '',
    publishedAt: job.published_at || '',
    description: job.description || '',
    verificationStatus: 'unverified',
  }
}

function catalogJobFromRow(job) {
  return {
    id: `${job.source}:${job.external_id}`,
    source: job.source,
    title: job.title,
    company: job.company,
    url: job.application_url,
    category: job.category || '',
    tags: tagsFromRow(job.tags),
    location: job.location || '',
    jobType: job.job_type || '',
    salary: job.salary || '',
    salaryMin: job.salary_min === null ? null : Number(job.salary_min),
    salaryMax: job.salary_max === null ? null : Number(job.salary_max),
    salaryCurrency: job.salary_currency || '',
    publishedAt: job.published_at || '',
    description: job.description || '',
    industryId: job.industry_id || null,
    subcategoryId: job.subcategory_id || null,
    classificationConfidence: job.classification_confidence || null,
    verificationStatus: job.verification_status || 'unverified',
    lastFetchedAt: job.last_fetched_at || '',
  }
}

function canonicalJobUrl(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    url.hash = ''
    for (const parameter of [...url.searchParams.keys()]) {
      if (parameter.toLowerCase().startsWith('utm_') ||
        ['ref', 'source', 'campaign', 'tracking', 'gh_src'].includes(parameter.toLowerCase())) {
        url.searchParams.delete(parameter)
      }
    }
    url.searchParams.sort()
    url.pathname = url.pathname.replace(/\/+$/, '') || '/'
    return url.toString()
  } catch {
    return ''
  }
}

router.get('/categories', (req, res) => {
  res.json({ data: jobTaxonomy })
})

router.post(
  '/webhook',
  verifyWebhookSignature,
  body('event').isIn(webhookEvents),
  body('job.id').isString().trim().notEmpty().isLength({ max: 191 }),
  body('job.source').optional().isString().trim().notEmpty().isLength({ max: 100 }),
  body('job.title').if((value, { req }) => req.body.event === 'job.upserted')
    .isString().trim().notEmpty().isLength({ max: 150 }),
  body('job.company').if((value, { req }) => req.body.event === 'job.upserted')
    .isString().trim().notEmpty().isLength({ max: 150 }),
  body('job.applicationUrl').if((value, { req }) => req.body.event === 'job.upserted')
    .isURL({ protocols: ['https'], require_protocol: true }).isLength({ max: 2048 }),
  body('job.description').optional().isString().isLength({ max: 10000 }),
  body('job.location').optional().isString().trim().isLength({ max: 200 }),
  body('job.salary').optional().isString().trim().isLength({ max: 100 }),
  body('job.category').optional().isString().trim().isLength({ max: 100 }),
  body('job.jobType').optional().isString().trim().isLength({ max: 100 }),
  body('job.tags').optional().isArray({ max: 30 }),
  body('job.tags.*').optional().isString().trim().isLength({ max: 50 }),
  body('job.publishedAt').optional({ values: 'falsy' }).isISO8601(),
  body('job.updatedAt').optional({ values: 'falsy' }).isISO8601(),
  validateRequest,
  async (req, res, next) => {
    const source = req.body.job.source || 'Recruiter'
    const externalId = req.body.job.id.trim()
    const updatedAt = req.body.job.updatedAt
      ? new Date(req.body.job.updatedAt).toISOString().slice(0, 19).replace('T', ' ')
      : new Date().toISOString().slice(0, 19).replace('T', ' ')

    try {
      if (req.body.event === 'job.closed') {
        await db.execute(
          `UPDATE job_listings
           SET status = 'closed', source_updated_at = ?, synced_at = CURRENT_TIMESTAMP
           WHERE source = ? AND external_id = ?`,
          [updatedAt, source, externalId],
        )
        return res.json({ data: { accepted: true, event: req.body.event } })
      }

      const job = req.body.job
      const publishedAt = job.publishedAt
        ? new Date(job.publishedAt).toISOString().slice(0, 19).replace('T', ' ')
        : null
      await db.execute(
        `INSERT INTO job_listings
          (source, external_id, company, role, status, location, salary, description, category,
           job_type, tags, application_url, published_at, source_updated_at)
         VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           company = VALUES(company),
           role = VALUES(role),
           status = 'active',
           location = VALUES(location),
           salary = VALUES(salary),
           description = VALUES(description),
           category = VALUES(category),
           job_type = VALUES(job_type),
           tags = VALUES(tags),
           application_url = VALUES(application_url),
           published_at = COALESCE(VALUES(published_at), published_at),
           source_updated_at = VALUES(source_updated_at),
           synced_at = CURRENT_TIMESTAMP`,
        [
          source,
          externalId,
          job.company.trim(),
          job.title.trim(),
          job.location?.trim() || null,
          job.salary?.trim() || null,
          job.description || null,
          job.category?.trim() || null,
          job.jobType?.trim() || null,
          JSON.stringify(job.tags || []),
          job.applicationUrl,
          publishedAt,
          updatedAt,
        ],
      )
      res.status(202).json({ data: { accepted: true, event: req.body.event } })
    } catch (error) {
      if (isListingsTableMissing(error)) {
        return res.status(503).json({ error: recruiterListingsSetupError })
      }
      next(error)
    }
  },
)

router.get(
  '/search',
  query('search').optional().isString().trim().isLength({ max: 100 }),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('offset').optional().isInt({ min: 0, max: 10000 }).toInt(),
  query('industryId').optional().matches(/^[a-z0-9-]{1,100}$/),
  query('subcategoryId').optional().matches(/^[a-z0-9-]{1,100}$/),
  query('employmentType').optional().isString().trim().isLength({ max: 100 }),
  validateRequest,
  async (req, res, next) => {
    let recruiterJobs = []
    let catalogJobs = []
    const warnings = []
    try {
      const [rows] = await db.execute(
        `SELECT source, external_id, company, role, location, salary, description, category,
                job_type, tags, application_url, published_at
         FROM job_listings
         WHERE status = 'active'
         ORDER BY source_updated_at DESC
         LIMIT 500`,
      )
      recruiterJobs = rows.map(recruiterJobFromRow)
    } catch (error) {
      if (isListingsTableMissing(error)) {
        warnings.push(recruiterListingsWarning)
      } else {
        return next(error)
      }
    }

    try {
      const [rows] = await db.execute(
        `SELECT source, external_id, title, company, location, job_type, salary, salary_min,
                salary_max, salary_currency, description, category, industry_id, subcategory_id,
                classification_confidence, tags, application_url, published_at,
                verification_status, last_fetched_at
         FROM job_catalog
         WHERE status = 'active'
         ORDER BY published_at DESC, last_fetched_at DESC
         LIMIT 2000`,
      )
      catalogJobs = rows.map(catalogJobFromRow)
    } catch (error) {
      if (error.code === 'ER_NO_SUCH_TABLE' && error.message.includes('job_catalog')) {
        warnings.push('The persistent job catalog is not initialized. Apply backend/migrations/006_job_catalog.sql to enable scheduled provider refreshes.')
      } else {
        return next(error)
      }
    }

    const providers = getEnabledProviders()
    const providerResults = await Promise.all(providers.map(async (provider) => {
      try {
        const search = provider.name === 'Adzuna' ? req.query.search || '' : ''
        return { name: provider.name, jobs: await provider.getJobs(search), error: null }
      } catch (error) {
        console.error(`${provider.name} job provider request failed:`, error)
        return { name: provider.name, jobs: [], error }
      }
    }))
    const failedProviders = providerResults.filter((result) => result.error)
    warnings.push(...failedProviders.map(
      ({ name }) => `${name} listings are temporarily unavailable. Please try again later.`,
    ))
    const providerJobs = providerResults.flatMap((result) => result.jobs)
    if (
      providerJobs.length === 0 &&
      failedProviders.length === providers.length &&
      recruiterJobs.length === 0 &&
      catalogJobs.length === 0
    ) {
      return res.status(502).json({ error: warnings.join(' ') })
    }

    const allJobsBySourceId = new Map()
    for (const job of [...recruiterJobs, ...catalogJobs, ...providerJobs]) {
      const prefix = `${job.source}:`
      const externalId = job.id.startsWith(prefix) ? job.id.slice(prefix.length) : job.id
      allJobsBySourceId.set(`${job.source}:${externalId}`, job)
    }
    const allJobsByUrl = new Map()
    for (const job of allJobsBySourceId.values()) {
      const canonicalUrl = canonicalJobUrl(job.url)
      const key = canonicalUrl || `${job.source}:${job.id}`
      if (!allJobsByUrl.has(key)) allJobsByUrl.set(key, job)
    }
    const allJobs = [...allJobsByUrl.values()].map((job) => {
      const classification = classifyJob(job)
      return {
        ...job,
        industryId: job.industryId || classification.industryId,
        subcategoryId: job.subcategoryId || classification.subcategoryId,
        classificationConfidence: job.classificationConfidence || classification.confidence,
      }
    })
    const searchTerms = String(req.query.search || '').toLocaleLowerCase().split(/\s+/).filter(Boolean)
    const matchingJobs = allJobs.filter((job) => {
      if (req.query.industryId && job.industryId !== req.query.industryId) return false
      if (req.query.subcategoryId && job.subcategoryId !== req.query.subcategoryId) return false
      if (
        req.query.employmentType &&
        !job.jobType.toLocaleLowerCase().includes(req.query.employmentType.toLocaleLowerCase())
      ) return false
      const searchableText = [
        job.title,
        job.company,
        job.source,
        job.category,
        job.location,
        job.jobType,
        ...job.tags,
        job.description.replace(/<[^>]*>/g, ' '),
      ].join(' ').toLocaleLowerCase()
      return searchTerms.every((term) => searchableText.includes(term))
    })
    const limit = Number(req.query.limit || 50)
    const offset = Number(req.query.offset || 0)

    res.json({
      data: {
        jobs: matchingJobs.slice(offset, offset + limit),
        total: matchingJobs.length,
        pagination: {
          limit,
          offset,
          total: matchingJobs.length,
          hasNext: offset + limit < matchingJobs.length,
        },
        sources: [...new Set(matchingJobs.map((job) => job.source))],
        warnings,
        updatedAt: new Date().toISOString(),
      },
    })
  },
)

module.exports = router
