import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Navbar from '../../components/layout/Navbar'
import SiteFooter from '../../components/layout/SiteFooter'
import { useAuth } from '../../hooks/useAuth'
import { api } from '../../services/api'
import './JobsPage.css'

const jobsPageSize = 20

function descriptionText(markup) {
  if (!markup) return ''
  const parser = new DOMParser()
  let text = markup
  for (let pass = 0; pass < 2; pass += 1) {
    const decoded = parser.parseFromString(text, 'text/html').body.textContent || ''
    if (decoded === text) break
    text = decoded
  }
  return text.trim()
}

function localDateString() {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function JobsPage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const userId = user?.id
  const industryId = searchParams.get('industryId') || ''
  const subcategoryId = searchParams.get('subcategoryId') || ''
  const [jobs, setJobs] = useState([])
  const [totalJobs, setTotalJobs] = useState(0)
  const [applications, setApplications] = useState([])
  const [trackedUserId, setTrackedUserId] = useState(null)
  const [search, setSearch] = useState(() => searchParams.get('search') || '')
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '')
  const [currentPage, setCurrentPage] = useState(1)
  const [expandedJobId, setExpandedJobId] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [savingJobId, setSavingJobId] = useState(null)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const [trackerError, setTrackerError] = useState('')
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 350)
    return () => window.clearTimeout(timeout)
  }, [search])

  useEffect(() => {
    let isActive = true
    let isFetchingJobs = false
    const refreshJobs = async () => {
      if (isFetchingJobs) return
      isFetchingJobs = true
      try {
        const parameters = new URLSearchParams({
          limit: String(jobsPageSize),
          offset: String((currentPage - 1) * jobsPageSize),
        })
        if (debouncedSearch.trim()) parameters.set('search', debouncedSearch.trim())
        if (industryId) parameters.set('industryId', industryId)
        if (subcategoryId) parameters.set('subcategoryId', subcategoryId)
        const employmentType = searchParams.get('employmentType')
        if (employmentType) parameters.set('employmentType', employmentType)
        const { jobs: remoteJobs, warnings = [], total = 0 } = await api.get(`/jobs/search?${parameters}`)
        if (isActive) {
          setJobs(remoteJobs)
          setTotalJobs(total)
          setWarning(warnings.join(' '))
          setError('')
        }
      } catch (loadError) {
        if (isActive) setError(loadError.message)
      } finally {
        isFetchingJobs = false
        if (isActive) setIsLoading(false)
      }
    }

    refreshJobs()
    const refreshInterval = window.setInterval(refreshJobs, 60_000)

    if (userId) {
      api.get('/applications')
        .then(({ applications: userApplications }) => {
          if (isActive) {
            setApplications(userApplications)
            setTrackedUserId(userId)
            setTrackerError('')
          }
        })
        .catch((loadError) => {
          if (isActive) setTrackerError(loadError.message)
        })
    }

    return () => {
      isActive = false
      window.clearInterval(refreshInterval)
    }
  }, [userId, reloadKey, debouncedSearch, currentPage, industryId, subcategoryId, searchParams])

  const isTrackerLoading = Boolean(userId) && trackedUserId !== userId && !trackerError
  const pageCount = Math.max(1, Math.ceil(totalJobs / jobsPageSize))
  const trackedByUrl = useMemo(
    () => new Map((trackedUserId === userId ? applications : []).filter((application) => application.application_url)
      .map((application) => [application.application_url, application])),
    [applications, trackedUserId, userId],
  )

  const visibleJobs = useMemo(() => {
    const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
    return jobs.filter((job) => {
      const searchableText = [
        job.title,
        job.company,
        job.source,
        job.category,
        job.location,
        job.jobType,
        ...job.tags,
        descriptionText(job.description),
      ].join(' ').toLocaleLowerCase()
      return terms.every((term) => searchableText.includes(term))
    })
  }, [jobs, search])

  async function trackJob(job) {
    setSavingJobId(job.id)
    setTrackerError('')
    setMessage('')
    try {
      const { application } = await api.post('/applications', {
        company: job.company,
        role: job.title,
        status: 'Saved',
        source: job.source,
        location: job.location,
        description: descriptionText(job.description).slice(0, 10000),
        applicationUrl: job.url,
      })
      setApplications((current) => [application, ...current])
      setTrackedUserId(userId)
      setMessage(`${job.title} at ${job.company} added to your tracker.`)
    } catch (saveError) {
      setTrackerError(saveError.message)
    } finally {
      setSavingJobId(null)
    }
  }

  async function markApplied(job, application) {
    setSavingJobId(job.id)
    setTrackerError('')
    setMessage('')
    try {
      const { application: updatedApplication } = await api.put(`/applications/${application.id}`, {
        status: 'Applied',
        appliedAt: localDateString(),
      })
      setApplications((current) => current.map((item) => (
        item.id === updatedApplication.id ? updatedApplication : item
      )))
      setMessage(`${job.title} at ${job.company} marked as applied.`)
    } catch (updateError) {
      setTrackerError(updateError.message)
    } finally {
      setSavingJobId(null)
    }
  }

  return (
    <div className="jobs-page">
      <Navbar />
      <main className="jobs-content">
        <header className="jobs-heading">
          <div>
            <p className="jobs-eyebrow">DISCOVER YOUR NEXT OPPORTUNITY</p>
            <h1>Job listings</h1>
            <p>Browse opportunities, check the original posting for current details, and track your applications.</p>
          </div>
          {user && <Link className="jobs-tracker-link" to="/#applications">My applications</Link>}
        </header>

        <section className="jobs-panel" aria-label="Job listings">
          <label className="jobs-search">
            Search jobs
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setCurrentPage(1)
              }}
              placeholder="Role, company, skill, or location"
            />
          </label>

          {(error || trackerError) && (
            <p className="jobs-error" role="alert">{error || trackerError}</p>
          )}
          {message && <p className="jobs-success" role="status">{message}</p>}
          <p className="jobs-sync-note">
            Feeds refresh on their own schedules. PathSprout cannot independently confirm every vacancy, so check the original posting before applying.
          </p>

          {isLoading ? (
            <p className="jobs-empty">Loading job listings…</p>
          ) : visibleJobs.length === 0 ? (
            error && jobs.length === 0 ? (
              <button className="jobs-secondary-button" type="button" onClick={() => {
                setIsLoading(true)
                setReloadKey((key) => key + 1)
              }}>
                Try again
              </button>
            ) : (
              <p className="jobs-empty">
                {jobs.length === 0 ? 'No listings are available right now.' : 'No jobs match your search.'}
              </p>
            )
          ) : (
            <>
              <p className="jobs-result-count">
                Showing {(currentPage - 1) * jobsPageSize + 1}–{(currentPage - 1) * jobsPageSize + visibleJobs.length} of {totalJobs} jobs
              </p>
              <div className="jobs-list">
                {visibleJobs.map((job) => {
                  const trackedApplication = trackedByUrl.get(job.url)
                  const description = descriptionText(job.description)
                  const isExpanded = expandedJobId === job.id
                  const isSaving = savingJobId === job.id

                  return (
                    <article className="job-listing-card" key={job.id}>
                      <div className="job-listing-top">
                        <div className="job-company-mark" aria-hidden="true">
                          {job.company.charAt(0).toUpperCase()}
                        </div>
                        <div className="job-listing-title">
                          <h2>{job.title}</h2>
                          <p>{job.company}</p>
                        </div>
                        {job.verificationStatus === 'unverified' && (
                          <span
                            className="job-verification-status"
                            title="PathSprout has not independently verified this listing. Check the original posting."
                          >
                            Unverified
                          </span>
                        )}
                        {trackedApplication && (
                          <span className="job-tracking-status">{trackedApplication.status}</span>
                        )}
                      </div>

                      <div className="job-metadata">
                        {job.location && <span>{job.location}</span>}
                        {job.jobType && <span>{job.jobType}</span>}
                        {job.category && <span>{job.category}</span>}
                        {job.salary && <span>{job.salary}</span>}
                        {formatDate(job.publishedAt) && <span>Posted {formatDate(job.publishedAt)}</span>}
                        {formatDate(job.lastFetchedAt) && <span>Feed checked {formatDate(job.lastFetchedAt)}</span>}
                      </div>

                      {job.tags.length > 0 && (
                        <ul className="job-tags" aria-label="Job skills">
                          {job.tags.slice(0, 6).map((tag) => <li key={tag}>{tag}</li>)}
                        </ul>
                      )}

                      {isExpanded && (
                        <div className="job-description">
                          <h3>Job description</h3>
                          <p>{description || 'No description provided.'}</p>
                        </div>
                      )}

                      <div className="job-listing-actions">
                        <button
                          className="jobs-text-button"
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedJobId(isExpanded ? null : job.id)}
                        >
                          {isExpanded ? 'Hide details' : 'View details'}
                        </button>
                        {trackedApplication ? (
                          trackedApplication.status === 'Saved' ? (
                            <button
                              className="jobs-secondary-button"
                              type="button"
                              disabled={isSaving || isTrackerLoading}
                              onClick={() => markApplied(job, trackedApplication)}
                            >
                              {isSaving ? 'Updating…' : 'Mark as applied'}
                            </button>
                          ) : (
                            <Link className="jobs-secondary-button" to="/#applications">View in tracker</Link>
                          )
                        ) : user ? (
                          <button
                            className="jobs-secondary-button"
                            type="button"
                            disabled={isSaving || isTrackerLoading || Boolean(trackerError)}
                            onClick={() => trackJob(job)}
                          >
                            {isSaving ? 'Saving…' : 'Save to tracker'}
                          </button>
                        ) : (
                          <Link className="jobs-secondary-button" to="/login">Sign in to track</Link>
                        )}
                        <a
                          className="jobs-apply-link"
                          href={job.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Apply on {job.source}
                        </a>
                      </div>
                    </article>
                  )
                })}
              </div>
              {pageCount > 1 && (
                <nav className="jobs-pagination" aria-label="Job result pages">
                  <button
                    className="jobs-secondary-button"
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => {
                      setIsLoading(true)
                      setCurrentPage((page) => page - 1)
                    }}
                  >
                    Previous
                  </button>
                  <span>Page {currentPage} of {pageCount}</span>
                  <button
                    className="jobs-secondary-button"
                    type="button"
                    disabled={currentPage >= pageCount}
                    onClick={() => {
                      setIsLoading(true)
                      setCurrentPage((page) => page + 1)
                    }}
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
          {warning && <p className="jobs-warning" role="status">{warning}</p>}
          <p className="jobs-attribution">
            Third-party listings may come from <a href="https://remotive.com" target="_blank" rel="noopener noreferrer">Remotive</a>,{' '}
            <a href="https://www.adzuna.com" target="_blank" rel="noopener noreferrer">Adzuna</a>, and{' '}
            <a href="https://www.arbeitnow.com" target="_blank" rel="noopener noreferrer">Arbeitnow</a>.
            Use each original posting for current details and to apply.
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

export default JobsPage
