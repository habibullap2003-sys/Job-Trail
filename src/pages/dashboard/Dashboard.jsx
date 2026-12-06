import { useEffect, useState } from 'react'
import {
  Bookmark,
  Briefcase,
  Bell,
  CircleX,
  ClipboardList,
  MessageCircle,
  Send,
  Star,
  Trophy,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { api } from '../../services/api'
import Navbar from '../../components/layout/Navbar'
import SiteFooter from '../../components/layout/SiteFooter'
import StatsCard from '../../components/dashboard/StatsCard'
import './Dashboard.css'

const statuses = [
  'Interested',
  'Saved',
  'Applied',
  'Assessment',
  'Interview',
  'Shortlisted',
  'Offer',
  'Rejected',
  'Withdrawn',
]
const emptyForm = {
  company: '',
  role: '',
  status: 'Applied',
  appliedAt: '',
  location: '',
  salary: '',
  notes: '',
  companyWebsite: '',
  applicationUrl: '',
}

function formatActivityDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function Dashboard() {
  const { user } = useAuth()
  const [jobs, setJobs] = useState([])
  const [allJobs, setAllJobs] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sort, setSort] = useState('newest')
  const [reloadKey, setReloadKey] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let isActive = true
    const parameters = new URLSearchParams({ sort })
    if (search.trim()) parameters.set('search', search.trim())
    if (statusFilter) parameters.set('status', statusFilter)

    Promise.all([
      api.get('/applications'),
      api.get(`/applications?${parameters.toString()}`),
    ])
      .then(([allData, filteredData]) => {
        if (!isActive) return
        setAllJobs(allData.applications)
        setJobs(filteredData.applications)
        setError('')
      })
      .catch((loadError) => {
        if (isActive) setError(loadError.message)
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [search, statusFilter, sort, reloadKey])

  async function saveEdit(event) {
    event.preventDefault()
    setIsSaving(true)
    setError('')
    setMessage('')

    try {
      const payload = {
        ...form,
        company: form.company.trim(),
        role: form.role.trim(),
        salary: form.salary ? Number(form.salary) : undefined,
      }
      await api.put(`/applications/${editingId}`, payload)
      setMessage('Application updated.')
      setForm(emptyForm)
      setEditingId(null)
      setError('')
      setReloadKey((key) => key + 1)
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  function editJob(job) {
    setEditingId(job.id)
    setForm({
      company: job.company,
      role: job.role,
      status: job.status,
      appliedAt: job.applied_at ? String(job.applied_at).slice(0, 10) : '',
      location: job.location || '',
      salary: job.salary ?? '',
      notes: job.notes || '',
      companyWebsite: job.company_website || '',
      applicationUrl: job.application_url || '',
    })
    setMessage('')
    setError('')
  }

  async function deleteJob(job) {
    if (!window.confirm(`Delete your application to ${job.company}? This cannot be undone.`)) return
    setError('')
    setMessage('')
    try {
      await api.delete(`/applications/${job.id}`)
      setMessage('Application deleted.')
      setError('')
      setReloadKey((key) => key + 1)
      if (editingId === job.id) {
        setEditingId(null)
        setForm(emptyForm)
      }
    } catch (deleteError) {
      setError(deleteError.message)
    }
  }

  function cancelEdit() {
    setEditingId(null)
    setForm(emptyForm)
    setError('')
    setMessage('')
  }

  const interviewCount = allJobs.filter((job) => job.status === 'Interview').length
  const offerCount = allJobs.filter((job) => job.status === 'Offer').length
  const shortlistedCount = allJobs.filter((job) => job.status === 'Shortlisted').length
  const appliedCount = allJobs.filter((job) => job.status === 'Applied').length
  const rejectedCount = allJobs.filter((job) => job.status === 'Rejected').length
  const savedCount = allJobs.filter((job) => job.status === 'Saved').length
  const recentActivities = [...allJobs]
    .sort((first, second) => String(second.updated_at || second.created_at || '')
      .localeCompare(String(first.updated_at || first.created_at || '')))
    .slice(0, 5)

  function updateForm(event) {
    setForm((currentForm) => ({ ...currentForm, [event.target.name]: event.target.value }))
  }

  useEffect(() => {
    if (editingId) {
      document.getElementById('edit-application')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [editingId])

  return (
    <div id="top" className="dashboard-page">
      <Navbar variant="workspace" />

      <div className="dashboard-layout">
        <aside className="dashboard-sidebar" aria-label="Workspace navigation">
          <p className="dashboard-sidebar-label">YOUR WORKSPACE</p>
          <nav>
            <Link className="dashboard-sidebar-link dashboard-sidebar-link-active" to="/dashboard">
              <Briefcase size={17} aria-hidden="true" /><span>Overview</span>
            </Link>
            <Link className="dashboard-sidebar-link" to="/jobs">
              <Send size={17} aria-hidden="true" /><span>Explore jobs</span>
            </Link>
            <Link className="dashboard-sidebar-link" to="/dashboard#applications">
              <ClipboardList size={17} aria-hidden="true" /><span>My applications</span>
            </Link>
            <Link className="dashboard-sidebar-link" to="/profile">
              <Star size={17} aria-hidden="true" /><span>My profile</span>
            </Link>
            <Link className="dashboard-sidebar-link" to="/alerts">
              <Bell size={17} aria-hidden="true" /><span>Job alerts</span>
            </Link>
          </nav>
          <div className="dashboard-sidebar-tip">
            <span><Trophy size={17} aria-hidden="true" /></span>
            <strong>Keep your momentum</strong>
            <p>A small next step is still progress.</p>
            <Link to="/jobs">Find a role <span aria-hidden="true">→</span></Link>
          </div>
        </aside>

        <main className="dashboard-content">
          <div className="dashboard-heading">
            <div>
              <p className="eyebrow">YOUR CAREER JOURNEY</p>
              <h1>Welcome back{user?.name ? `, ${user.name}` : ''}</h1>
              <p>Keep every opportunity moving forward.</p>
            </div>
            <Link className="dashboard-explore-link" to="/jobs">Explore jobs</Link>
          </div>

          <div className="stats-container">
            <StatsCard title="Applications" count={isLoading || error ? '—' : allJobs.length} icon={ClipboardList} tone="violet" />
            <StatsCard title="Saved" count={isLoading || error ? '—' : savedCount} icon={Bookmark} tone="green" />
            <StatsCard title="Applied" count={isLoading || error ? '—' : appliedCount} icon={Send} tone="blue" />
            <StatsCard title="Shortlisted" count={isLoading || error ? '—' : shortlistedCount} icon={Star} tone="amber" />
            <StatsCard title="Interviews" count={isLoading || error ? '—' : interviewCount} icon={MessageCircle} tone="teal" />
            <StatsCard title="Offers" count={isLoading || error ? '—' : offerCount} icon={Trophy} tone="green" />
            <StatsCard title="Rejected" count={isLoading || error ? '—' : rejectedCount} icon={CircleX} tone="rose" />
          </div>

          {!isLoading && !error && (
            <section className="recent-activity" aria-labelledby="recent-activity-title">
              <div className="section-heading">
                <div>
                  <h2 id="recent-activity-title">Recent application activity</h2>
                  <p>Your most recently updated tracker entries.</p>
                </div>
                <Link to="/dashboard#applications">View all</Link>
              </div>
              {recentActivities.length === 0 ? (
                <p className="empty-state">Your application activity will appear here when you save or track a job.</p>
              ) : (
                <ul className="recent-activity-list">
                  {recentActivities.map((job) => {
                    const updatedAt = formatActivityDate(job.updated_at || job.created_at)
                    return (
                      <li className="recent-activity-item" key={job.id}>
                        <div>
                          <strong>{job.role}</strong>
                          <span>{job.company}{updatedAt ? ` · Updated ${updatedAt}` : ''}</span>
                        </div>
                        <span className="status-badge" data-status={job.status.toLowerCase()}>{job.status}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )}

          {editingId && (
            <section className="application-panel" id="edit-application">
              <div className="section-heading">
                <div>
                  <h2>Edit application</h2>
                  <p>Update your opportunity details.</p>
                </div>
              </div>
              <form className="job-form" onSubmit={saveEdit}>
                <label>
                  Company
                  <input
                    type="text"
                    name="company"
                    value={form.company}
                    onChange={updateForm}
                    maxLength={100}
                    required
                  />
                </label>
                <label>
                  Role
                  <input
                    type="text"
                    name="role"
                    value={form.role}
                    onChange={updateForm}
                    maxLength={100}
                    required
                  />
                </label>
                <label>
                  Status
                  <select name="status" value={form.status} onChange={updateForm}>
                    {statuses.map((status) => <option key={status}>{status}</option>)}
                  </select>
                </label>
                <label>
                  Application date
                  <input type="date" name="appliedAt" value={form.appliedAt} onChange={updateForm} />
                </label>
                <label>
                  Location
                  <input type="text" name="location" value={form.location} onChange={updateForm} maxLength={200} />
                </label>
                <label>
                  Salary (optional)
                  <input
                    type="number"
                    name="salary"
                    value={form.salary}
                    onChange={updateForm}
                    min="0"
                    step="0.01"
                  />
                </label>
                <label>
                  Company website
                  <input
                    type="url"
                    name="companyWebsite"
                    value={form.companyWebsite}
                    onChange={updateForm}
                    placeholder="https://example.com"
                  />
                </label>
                <label>
                  Application link
                  <input
                    type="url"
                    name="applicationUrl"
                    value={form.applicationUrl}
                    onChange={updateForm}
                    placeholder="https://example.com/careers"
                  />
                </label>
                <label className="form-wide">
                  Notes
                  <textarea name="notes" value={form.notes} onChange={updateForm} rows="3" maxLength={10000} />
                </label>
                <button type="submit" disabled={isSaving}>
                  {isSaving ? 'Saving…' : 'Save changes'}
                </button>
                <button className="secondary-button" type="button" onClick={cancelEdit}>Cancel</button>
              </form>
              {error && <p className="error-message" role="alert">{error}</p>}
            </section>
          )}

          <section className="applications-section" id="applications">
            <div className="section-heading">
              <div>
                <h2>My applications</h2>
                <p>Your latest job opportunities and their status.</p>
              </div>
              <span className="application-count">{allJobs.length} total</span>
            </div>

            {message && <p className="success-message" role="status">{message}</p>}

            <div className="application-filters">
              <label>
                Search
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Company or role"
                />
              </label>
              <label>
                Status
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="">All statuses</option>
                  {statuses.map((status) => <option key={status}>{status}</option>)}
                </select>
              </label>
              <label>
                Sort
                <select value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                </select>
              </label>
            </div>

            {isLoading ? (
              <p className="empty-state">Loading your applications…</p>
            ) : error ? (
              <p className="empty-state" role="alert">{error}</p>
            ) : jobs.length === 0 ? (
              allJobs.length === 0 ? (
                <div className="empty-state-card">
                  <h3>Your tracker is ready</h3>
                  <p>Explore active jobs and save opportunities to keep your applications organized here.</p>
                  <Link className="dashboard-explore-link" to="/jobs">Explore active jobs</Link>
                </div>
              ) : <p className="empty-state">No applications match these filters.</p>
            ) : (
              <div className="application-list">
                {jobs.map((job) => (
                  <article className="application-card" key={job.id}>
                    <div className="company-mark">{job.company?.charAt(0)?.toUpperCase()}</div>
                    <div className="application-details">
                      <h3>{job.role}</h3>
                      <p>{job.company}{job.location ? ` · ${job.location}` : ''}</p>
                      {job.applied_at && <p>Applied {String(job.applied_at).slice(0, 10)}</p>}
                    </div>
                    <span className="status-badge" data-status={job.status.toLowerCase()}>{job.status}</span>
                    <div className="application-actions">
                      <button type="button" className="text-button" onClick={() => editJob(job)}>Edit</button>
                      <button type="button" className="text-button danger-button" onClick={() => deleteJob(job)}>Delete</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
      <SiteFooter />
    </div>
  )
}

export default Dashboard