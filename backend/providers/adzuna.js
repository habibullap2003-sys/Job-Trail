const API_BASE_URL = 'https://api.adzuna.com/v1/api/jobs'
const CACHE_DURATION = 6 * 60 * 60 * 1000
const MAX_CACHE_ENTRIES = 20
const currencyByCountry = {
  au: 'AUD',
  at: 'EUR',
  be: 'EUR',
  br: 'BRL',
  ca: 'CAD',
  ch: 'CHF',
  de: 'EUR',
  es: 'EUR',
  fr: 'EUR',
  gb: 'GBP',
  in: 'INR',
  it: 'EUR',
  mx: 'MXN',
  nl: 'EUR',
  nz: 'NZD',
  pl: 'PLN',
  ru: 'RUB',
  sg: 'SGD',
  us: 'USD',
  za: 'ZAR',
}
const cache = new Map()
const requests = new Map()

function isEnabled() {
  return process.env.ADZUNA_ENABLED === 'true'
}

function normalizeJob(job, country, lastFetchedAt) {
  if (!job || !job.id || !job.title || !job.company?.display_name || !job.redirect_url) {
    return null
  }

  let url
  try {
    url = new URL(job.redirect_url)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null

  const salaryMin = job.salary_min !== null &&
      job.salary_min !== undefined &&
      Number.isFinite(Number(job.salary_min))
    ? Number(job.salary_min)
    : null
  const salaryMax = job.salary_max !== null &&
      job.salary_max !== undefined &&
      Number.isFinite(Number(job.salary_max))
    ? Number(job.salary_max)
    : null
  const salaryCurrency = currencyByCountry[country] || ''
  const salaryRange = [salaryMin, salaryMax].filter((value) => value !== null)
    .map((value) => new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(value))
    .join('–')

  return {
    id: `Adzuna:${String(job.id)}`,
    source: 'Adzuna',
    title: String(job.title),
    company: String(job.company.display_name),
    url: job.redirect_url,
    category: typeof job.category?.label === 'string' ? job.category.label : '',
    tags: [],
    location: typeof job.location?.display_name === 'string' ? job.location.display_name : '',
    jobType: [job.contract_time, job.contract_type].filter((value) => typeof value === 'string').join(', '),
    salary: salaryRange && salaryCurrency ? `${salaryCurrency} ${salaryRange}` : '',
    salaryMin,
    salaryMax,
    salaryCurrency,
    publishedAt: typeof job.created === 'string' ? job.created : '',
    description: typeof job.description === 'string' ? job.description.slice(0, 10000) : '',
    verificationStatus: 'unverified',
    lastFetchedAt,
  }
}

async function loadJobs(search) {
  const appId = process.env.ADZUNA_APP_ID
  const appKey = process.env.ADZUNA_APP_KEY
  if (!appId || !appKey) {
    throw new Error('Set ADZUNA_APP_ID and ADZUNA_APP_KEY in backend/.env to enable Adzuna')
  }

  const country = (process.env.ADZUNA_COUNTRY || 'in').toLowerCase()
  if (!/^[a-z]{2}$/.test(country)) {
    throw new Error('ADZUNA_COUNTRY must be a two-letter country code')
  }

  const endpoint = new URL(`${API_BASE_URL}/${country}/search/1`)
  endpoint.searchParams.set('app_id', appId)
  endpoint.searchParams.set('app_key', appKey)
  endpoint.searchParams.set('results_per_page', '50')
  endpoint.searchParams.set('content-type', 'application/json')
  if (search) endpoint.searchParams.set('what', search)

  let response
  try {
    response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    throw new Error('Adzuna request failed before a response was received')
  }
  if (!response.ok) throw new Error(`Adzuna returned HTTP ${response.status}`)

  const payload = await response.json()
  if (!Array.isArray(payload.results)) throw new Error('Adzuna returned an invalid jobs response')

  const lastFetchedAt = new Date().toISOString()
  return payload.results.map((job) => normalizeJob(job, country, lastFetchedAt)).filter(Boolean)
}

async function getJobs(search = '') {
  if (!isEnabled()) return []

  const normalizedSearch = String(search).trim().replace(/\s+/g, ' ').slice(0, 100)
  const country = (process.env.ADZUNA_COUNTRY || 'in').toLowerCase()
  const cacheKey = `${country}:${normalizedSearch.toLocaleLowerCase()}`
  const cached = cache.get(cacheKey)
  if (cached && Date.now() < cached.expiresAt) return cached.jobs
  if (requests.has(cacheKey)) return requests.get(cacheKey)

  const request = loadJobs(normalizedSearch)
    .then((jobs) => {
      cache.set(cacheKey, { jobs, expiresAt: Date.now() + CACHE_DURATION })
      if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value)
      return jobs
    })
    .finally(() => requests.delete(cacheKey))

  requests.set(cacheKey, request)
  return request
}

module.exports = { getJobs, isEnabled }
