const feedCacheDuration = 6 * 60 * 60 * 1000
let cachedJobs = null
let cacheExpiresAt = 0
let lastFetchAttemptAt = 0
let feedRequest = null

function isRemotiveJobUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'remotive.com'
  } catch {
    return false
  }
}

function normalizeJob(job, lastFetchedAt) {
  if (!job || !job.id || !job.title || !job.company_name || !isRemotiveJobUrl(job.url)) {
    return null
  }

  return {
    id: String(job.id),
    source: 'Remotive',
    title: String(job.title),
    company: String(job.company_name),
    url: job.url,
    category: typeof job.category === 'string' ? job.category : '',
    tags: Array.isArray(job.tags) ? job.tags.filter((tag) => typeof tag === 'string') : [],
    location: typeof job.candidate_required_location === 'string' ? job.candidate_required_location : '',
    jobType: typeof job.job_type === 'string' ? job.job_type : '',
    salary: typeof job.salary === 'string' ? job.salary : '',
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: '',
    publishedAt: typeof job.publication_date === 'string' ? job.publication_date : '',
    description: typeof job.description === 'string' ? job.description.slice(0, 10000) : '',
    verificationStatus: 'unverified',
    lastFetchedAt,
  }
}

async function getJobs() {
  if (cachedJobs && Date.now() < cacheExpiresAt) return cachedJobs
  if (feedRequest) return feedRequest

  if (Date.now() - lastFetchAttemptAt < feedCacheDuration) {
    throw new Error('Remotive job feed is temporarily unavailable')
  }

  lastFetchAttemptAt = Date.now()
  feedRequest = (async () => {
    const response = await fetch('https://remotive.com/api/remote-jobs', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error(`Remotive returned HTTP ${response.status}`)

    const payload = await response.json()
    if (!Array.isArray(payload.jobs)) throw new Error('Remotive returned an invalid jobs response')

    const lastFetchedAt = new Date().toISOString()
    cachedJobs = payload.jobs.map((job) => normalizeJob(job, lastFetchedAt)).filter(Boolean)
    cacheExpiresAt = Date.now() + feedCacheDuration
    return cachedJobs
  })().finally(() => {
    feedRequest = null
  })

  return feedRequest
}

module.exports = { getJobs }
