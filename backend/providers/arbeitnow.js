const API_URL = 'https://www.arbeitnow.com/api/job-board-api'
const CACHE_DURATION = 60 * 60 * 1000
let cachedJobs = null
let cacheExpiresAt = 0
let feedRequest = null

function isEnabled() {
  return process.env.ARBEITNOW_ENABLED === 'true'
}

function isAllowedJobUrl(value) {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

function normalizeJob(job, lastFetchedAt) {
  if (!job || !job.slug || !job.title || !job.company_name || !isAllowedJobUrl(job.url)) {
    return null
  }

  const jobTypes = Array.isArray(job.job_types)
    ? job.job_types.filter((type) => typeof type === 'string')
    : []
  if (job.remote && !jobTypes.some((type) => type.toLowerCase() === 'remote')) {
    jobTypes.push('Remote')
  }

  const publishedAt = Number.isFinite(Number(job.created_at))
    ? new Date(Number(job.created_at) * 1000).toISOString()
    : ''

  return {
    id: `Arbeitnow:${String(job.slug)}`,
    source: 'Arbeitnow',
    title: String(job.title),
    company: String(job.company_name),
    url: job.url,
    category: '',
    tags: Array.isArray(job.tags) ? job.tags.filter((tag) => typeof tag === 'string') : [],
    location: typeof job.location === 'string' ? job.location : '',
    jobType: jobTypes.join(', '),
    salary: '',
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: '',
    publishedAt,
    description: typeof job.description === 'string' ? job.description.slice(0, 10000) : '',
    verificationStatus: 'unverified',
    lastFetchedAt,
  }
}

async function getJobs() {
  if (!isEnabled()) return []
  if (process.env.ARBEITNOW_TERMS_CONFIRMED !== 'true') {
    throw new Error('Confirm Arbeitnow API terms in backend/.env before enabling this provider')
  }
  if (cachedJobs && Date.now() < cacheExpiresAt) return cachedJobs
  if (feedRequest) return feedRequest

  feedRequest = (async () => {
    const response = await fetch(API_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error(`Arbeitnow returned HTTP ${response.status}`)

    const payload = await response.json()
    if (!Array.isArray(payload.data)) throw new Error('Arbeitnow returned an invalid jobs response')

    const lastFetchedAt = new Date().toISOString()
    cachedJobs = payload.data.map((job) => normalizeJob(job, lastFetchedAt)).filter(Boolean)
    cacheExpiresAt = Date.now() + CACHE_DURATION
    return cachedJobs
  })().finally(() => {
    feedRequest = null
  })

  return feedRequest
}

module.exports = { getJobs, isEnabled }
