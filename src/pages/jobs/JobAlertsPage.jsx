import { useEffect, useMemo, useState } from 'react'
import { Bell, Pause, Play, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import Navbar from '../../components/layout/Navbar'
import SiteFooter from '../../components/layout/SiteFooter'
import { api } from '../../services/api'
import './JobAlertsPage.css'

const emptyForm = {
  name: '',
  searchTerm: '',
  industryId: '',
  subcategoryId: '',
  employmentType: '',
  location: '',
  frequency: 'daily',
}

function JobAlertsPage() {
  const [alerts, setAlerts] = useState([])
  const [industries, setIndustries] = useState([])
  const [employmentTypes, setEmploymentTypes] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([api.get('/job-alerts'), api.get('/jobs/categories')])
      .then(([alertData, taxonomyData]) => {
        if (!active) return
        setAlerts(alertData.alerts)
        setIndustries(taxonomyData.industries)
        setEmploymentTypes(taxonomyData.defaults.employmentTypes)
        setError('')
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
  }, [])

  const selectedIndustry = industries.find((industry) => industry.id === form.industryId)
  const availableSubcategories = useMemo(
    () => selectedIndustry?.subcategories || [],
    [selectedIndustry],
  )

  async function createAlert(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSaving(true)
    try {
      const { alert } = await api.post('/job-alerts', {
        ...form,
        searchTerm: form.searchTerm.trim() || undefined,
        industryId: form.industryId || undefined,
        subcategoryId: form.subcategoryId || undefined,
        employmentType: form.employmentType || undefined,
        location: form.location.trim() || undefined,
      })
      setAlerts((current) => [alert, ...current])
      setForm(emptyForm)
      setMessage('Your job alert has been created.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  async function toggleAlert(alert) {
    setError('')
    try {
      const { alert: updated } = await api.patch(`/job-alerts/${alert.id}`, {
      isActive: Number(alert.is_active) !== 1,
      })
      setAlerts((current) => current.map((item) => item.id === updated.id ? updated : item))
    } catch (updateError) {
      setError(updateError.message)
    }
  }

  async function deleteAlert(alert) {
    setError('')
    try {
      await api.delete(`/job-alerts/${alert.id}`)
      setAlerts((current) => current.filter((item) => item.id !== alert.id))
      setMessage('Job alert deleted.')
    } catch (deleteError) {
      setError(deleteError.message)
    }
  }

  function updateForm(event) {
    const { name, value } = event.target
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'industryId' ? { subcategoryId: '' } : {}),
    }))
  }

  return (
    <div className="job-alerts-page">
      <Navbar variant="workspace" />
      <main className="job-alerts-content">
        <header className="job-alerts-heading">
          <span className="job-alerts-icon"><Bell size={22} aria-hidden="true" /></span>
          <p className="jobs-eyebrow">STAY CLOSE TO THE RIGHT OPPORTUNITY</p>
          <h1>Job alerts</h1>
          <p>Create a search once and receive a digest when matching listings are added.</p>
        </header>

        {(error || message) && (
          <p className={error ? 'job-alerts-message job-alerts-error' : 'job-alerts-message'} role={error ? 'alert' : 'status'}>
            {error || message}
          </p>
        )}

        <section className="job-alerts-panel" aria-labelledby="create-alert-title">
          <h2 id="create-alert-title">Create an alert</h2>
          <form className="job-alerts-form" onSubmit={createAlert}>
            <label>
              Alert name
              <input name="name" value={form.name} onChange={updateForm} maxLength="80" required />
            </label>
            <label>
              Keywords
              <input
                name="searchTerm"
                value={form.searchTerm}
                onChange={updateForm}
                maxLength="100"
                placeholder="e.g. React, process engineer"
              />
            </label>
            <label>
              Industry
              <select name="industryId" value={form.industryId} onChange={updateForm}>
                <option value="">Any industry</option>
                {industries.map((industry) => (
                  <option key={industry.id} value={industry.id}>{industry.name}</option>
                ))}
              </select>
            </label>
            <label>
              Specialization
              <select
                name="subcategoryId"
                value={form.subcategoryId}
                onChange={updateForm}
                disabled={!availableSubcategories.length}
              >
                <option value="">Any specialization</option>
                {availableSubcategories.map((subcategory) => (
                  <option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>
                ))}
              </select>
            </label>
            <label>
              Employment type
              <select name="employmentType" value={form.employmentType} onChange={updateForm}>
                <option value="">Any type</option>
                {employmentTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label>
              Location
              <input
                name="location"
                value={form.location}
                onChange={updateForm}
                maxLength="200"
                placeholder="City, region, or remote"
              />
            </label>
            <label>
              Digest frequency
              <select name="frequency" value={form.frequency} onChange={updateForm}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            <button className="jobs-secondary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Creating…' : 'Create job alert'}
            </button>
          </form>
        </section>

        <section className="job-alerts-panel" aria-labelledby="saved-alerts-title">
          <h2 id="saved-alerts-title">Your alerts</h2>
          {isLoading ? (
            <p className="job-alerts-empty">Loading alerts…</p>
          ) : alerts.length === 0 ? (
            <p className="job-alerts-empty">No alerts yet. Create one to follow new matching listings.</p>
          ) : (
            <ul className="job-alerts-list">
              {alerts.map((alert) => {
                const isActive = Number(alert.is_active) === 1
                return (
                  <li className="job-alert-row" key={alert.id}>
                    <div>
                      <h3>{alert.name}</h3>
                      <p>
                        {[alert.search_term, alert.location, alert.frequency].filter(Boolean).join(' · ')}
                      </p>
                      {alert.search_term && (
                        <Link to={`/jobs?search=${encodeURIComponent(alert.search_term)}`}>Browse matching jobs</Link>
                      )}
                    </div>
                    <span className={`job-alert-state ${isActive ? 'job-alert-state-active' : ''}`}>
                      {isActive ? 'Active' : 'Paused'}
                    </span>
                    <button type="button" className="job-alert-icon-button" onClick={() => toggleAlert(alert)}>
                      {isActive ? <Pause size={17} /> : <Play size={17} />}
                      <span className="visually-hidden">{isActive ? 'Pause' : 'Resume'} {alert.name}</span>
                    </button>
                    <button type="button" className="job-alert-icon-button job-alert-delete" onClick={() => deleteAlert(alert)}>
                      <Trash2 size={17} aria-hidden="true" />
                      <span className="visually-hidden">Delete {alert.name}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

export default JobAlertsPage
