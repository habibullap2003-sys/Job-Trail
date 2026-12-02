const db = require('../db')
const { getEnabledProviders } = require('../providers')
const { classifyJob } = require('./classifyJob')

const syncLockName = 'jobtrail_provider_catalog_sync'
const syncInterval = 6 * 60 * 60 * 1000
const upsertChunkSize = 100
const insertColumns = [
  'source',
  'external_id',
  'title',
  'company',
  'status',
  'verification_status',
  'location',
  'job_type',
  'salary',
  'salary_min',
  'salary_max',
  'salary_currency',
  'description',
  'category',
  'industry_id',
  'subcategory_id',
  'classification_confidence',
  'tags',
  'application_url',
  'published_at',
  'last_fetched_at',
]

function mysqlDateTime(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 19).replace('T', ' ')
}

function toCatalogRow(job) {
  if (!job || typeof job.source !== 'string' || typeof job.id !== 'string') return null
  const prefix = `${job.source}:`
  const externalId = job.id.startsWith(prefix) ? job.id.slice(prefix.length) : job.id
  if (!externalId || !job.title || !job.company || !job.url) return null
  const classification = classifyJob(job)

  return [
    job.source,
    externalId,
    job.title.slice(0, 150),
    job.company.slice(0, 150),
    'active',
    job.verificationStatus === 'verified' ? 'verified' : 'unverified',
    job.location?.slice(0, 200) || null,
    job.jobType?.slice(0, 100) || null,
    job.salary?.slice(0, 100) || null,
    Number.isFinite(job.salaryMin) ? job.salaryMin : null,
    Number.isFinite(job.salaryMax) ? job.salaryMax : null,
    job.salaryCurrency?.slice(0, 3) || null,
    job.description?.slice(0, 10000) || null,
    job.category?.slice(0, 100) || null,
    classification.industryId,
    classification.subcategoryId,
    classification.confidence,
    JSON.stringify(Array.isArray(job.tags) ? job.tags : []),
    job.url,
    mysqlDateTime(job.publishedAt),
    mysqlDateTime(job.lastFetchedAt) || mysqlDateTime(new Date()),
  ]
}

async function acquireSyncLock() {
  const connection = await db.getConnection()
  try {
    const [rows] = await connection.query('SELECT GET_LOCK(?, 0) AS acquired', [syncLockName])
    if (Number(rows[0]?.acquired) !== 1) {
      connection.release()
      return null
    }
    return connection
  } catch (error) {
    connection.release()
    throw error
  }
}

async function releaseSyncLock(connection) {
  try {
    await connection.query('SELECT RELEASE_LOCK(?)', [syncLockName])
  } finally {
    connection.release()
  }
}

async function writeRows(rows) {
  for (let offset = 0; offset < rows.length; offset += upsertChunkSize) {
    const chunk = rows.slice(offset, offset + upsertChunkSize)
    const placeholders = chunk.map(() => `(${insertColumns.map(() => '?').join(', ')})`).join(', ')
    const updates = insertColumns.slice(2).map((column) => (
      `${column} = VALUES(${column})`
    )).join(', ')
    await db.execute(
      `INSERT INTO job_catalog (${insertColumns.join(', ')})
       VALUES ${placeholders}
       ON DUPLICATE KEY UPDATE ${updates}, updated_at = CURRENT_TIMESTAMP`,
      chunk.flat(),
    )
  }
}

async function syncProviderJobs(providers = getEnabledProviders()) {
  const lockConnection = await acquireSyncLock()
  if (!lockConnection) return { skipped: true, providers: 0, jobs: 0 }

  try {
    await db.execute('SELECT 1 FROM job_catalog LIMIT 0')
    const results = await Promise.all(providers.map(async (provider) => {
      try {
        return { name: provider.name, jobs: await provider.getJobs(), error: null }
      } catch (error) {
        console.error(`${provider.name} job catalog refresh failed:`, error)
        return { name: provider.name, jobs: [], error }
      }
    }))

    const successfulResults = results.filter((result) => !result.error)
    if (successfulResults.length === 0) {
      throw new Error('No job providers were available for the catalog refresh')
    }

    const rowsBySourceId = new Map()
    for (const result of successfulResults) {
      for (const job of result.jobs) {
        const row = toCatalogRow(job)
        if (row) rowsBySourceId.set(`${row[0]}:${row[1]}`, row)
      }
    }
    await writeRows([...rowsBySourceId.values()])

    return {
      skipped: false,
      providers: successfulResults.length,
      jobs: rowsBySourceId.size,
      failedProviders: results.filter((result) => result.error).map((result) => result.name),
    }
  } finally {
    await releaseSyncLock(lockConnection)
  }
}

function startJobCatalogSync() {
  let running = false
  const refresh = async () => {
    if (running) return
    running = true
    try {
      const result = await syncProviderJobs()
      if (!result.skipped) {
        console.info(`Job catalog refreshed from ${result.providers} provider(s): ${result.jobs} listing(s)`)
      }
    } catch (error) {
      console.error('Job catalog refresh failed:', error)
    } finally {
      running = false
    }
  }

  void refresh()
  const timer = setInterval(refresh, syncInterval)
  timer.unref()
  return timer
}

module.exports = { syncProviderJobs, startJobCatalogSync }
