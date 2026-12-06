import { useEffect, useState } from 'react'
import { ExternalLink, ShieldCheck } from 'lucide-react'
import Navbar from '../../components/layout/Navbar'
import SiteFooter from '../../components/layout/SiteFooter'
import { api } from '../../services/api'
import './AdminJobsPage.css'

function AdminJobsPage() {
  const [jobs, setJobs] = useState([])
  const [verificationStatus, setVerificationStatus] = useState('unverified')
  const [isLoading, setIsLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    api.get(`/admin/jobs?verificationStatus=${verificationStatus}`)
      .then(({ jobs: results }) => {
        if (active) {
          setJobs(results)
          setError('')
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [verificationStatus])

  async function reviewJob(job, changes, successMessage) {
    setSavingId(job.id)
    setError('')
    setMessage('')
    try {
      const { job: updated } = await api.patch(`/admin/jobs/${job.id}`, changes)
      setJobs((current) => current
        .map((item) => item.id === job.id ? { ...item, ...updated } : item)
        .filter((item) => item.verification_status === verificationStatus))
      setMessage(successMessage)
    } catch (reviewError) {
      setError(reviewError.message)
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="admin-jobs-page">
      <Navbar variant="workspace" />
      <main className="admin-jobs-content">
        <header className="admin-jobs-heading">
          <span className="admin-jobs-icon"><ShieldCheck size={23} aria-hidden="true" /></span>
          <p className="jobs-eyebrow">PATHSPROUT ADMINISTRATION</p>
          <h1>Job listing review</h1>
          <p>Review the original source before marking a listing verified. This does not guarantee the employer still accepts applications.</p>
        </header>

        <section className="admin-jobs-panel" aria-label="Listings for review">
          <label className="admin-jobs-filter">
            Verification status
            <select
              value={verificationStatus}
              onChange={(event) => {
                setIsLoading(true)
                setVerificationStatus(event.target.value)
              }}
            >
              <option value="unverified">Needs review</option>
              <option value="verified">Verified</option>
              <option value="expired">Expired</option>
            </select>
          </label>

          {error && <p className="admin-jobs-error" role="alert">{error}</p>}
          {message && <p className="admin-jobs-message" role="status">{message}</p>}
          {isLoading ? (
            <p className="admin-jobs-empty">Loading listings…</p>
          ) : jobs.length === 0 ? (
            <p className="admin-jobs-empty">No listings match this review status.</p>
          ) : (
            <ul className="admin-job-list">
              {jobs.map((job) => (
                <li className="admin-job-card" key={job.id}>
                  <div className="admin-job-info">
                    <span className="admin-job-source">{job.source}</span>
                    <h2>{job.title}</h2>
                    <p>{job.company}{job.location ? ` · ${job.location}` : ''}</p>
                    <a href={job.application_url} target="_blank" rel="noopener noreferrer">
                      Open original listing <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  </div>
                  <div className="admin-job-actions">
                    {job.verification_status !== 'verified' && (
                      <button
                        type="button"
                        disabled={savingId === job.id}
                        onClick={() => reviewJob(job, { verificationStatus: 'verified' }, 'Listing marked verified.')}
                      >
                        Verify
                      </button>
                    )}
                    {job.verification_status !== 'expired' && (
                      <button
                        className="admin-job-expire"
                        type="button"
                        disabled={savingId === job.id}
                        onClick={() => reviewJob(job, { verificationStatus: 'expired', status: 'closed' }, 'Listing marked expired and closed.')}
                      >
                        Mark expired
                      </button>
                    )}
                    {job.status === 'active' ? (
                      <button
                        className="admin-job-close"
                        type="button"
                        disabled={savingId === job.id}
                        onClick={() => reviewJob(job, { status: 'closed' }, 'Listing closed.')}
                      >
                        Close listing
                      </button>
                    ) : (
                      <button
                        className="admin-job-close"
                        type="button"
                        disabled={savingId === job.id || job.verification_status === 'expired'}
                        onClick={() => reviewJob(job, { status: 'active' }, 'Listing reopened.')}
                      >
                        Reopen listing
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

export default AdminJobsPage
