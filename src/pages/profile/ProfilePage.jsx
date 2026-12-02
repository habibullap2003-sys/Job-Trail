import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../../components/layout/Navbar'
import SiteFooter from '../../components/layout/SiteFooter'
import PasswordInput from '../../components/forms/PasswordInput'
import { useAuth } from '../../hooks/useAuth'
import { api } from '../../services/api'
import './ProfilePage.css'

const emptyProfile = {
  phone: '',
  phoneVerified: false,
  education: [],
  experience: [],
  internships: [],
  hasPhoto: false,
}

const sectionDefinitions = [
  {
    key: 'education',
    title: 'Education',
    description: 'Add your degrees, courses, and academic background.',
    fields: [
      { key: 'institution', label: 'School or institution', required: true },
      { key: 'degree', label: 'Degree' },
      { key: 'field', label: 'Field of study' },
      { key: 'startDate', label: 'Start date', type: 'month' },
      { key: 'endDate', label: 'End date', type: 'month' },
    ],
  },
  {
    key: 'experience',
    title: 'Experience',
    description: 'Show the roles and projects you have worked on.',
    fields: [
      { key: 'company', label: 'Company', required: true },
      { key: 'role', label: 'Role or title', required: true },
      { key: 'startDate', label: 'Start date', type: 'month' },
      { key: 'endDate', label: 'End date', type: 'month' },
      { key: 'description', label: 'Description', type: 'textarea', wide: true },
    ],
  },
  {
    key: 'internships',
    title: 'Internships',
    description: 'Include internships, placements, and training roles.',
    fields: [
      { key: 'company', label: 'Company', required: true },
      { key: 'role', label: 'Role or title', required: true },
      { key: 'startDate', label: 'Start date', type: 'month' },
      { key: 'endDate', label: 'End date', type: 'month' },
      { key: 'description', label: 'Description', type: 'textarea', wide: true },
    ],
  },
]

function copyProfile(profile) {
  return {
    phone: profile.phone || '',
    education: (profile.education || []).map((item) => ({ ...item })),
    experience: (profile.experience || []).map((item) => ({ ...item })),
    internships: (profile.internships || []).map((item) => ({ ...item })),
  }
}

function ProfilePage() {
  const { user, updateUser } = useAuth()
  const photoInputRef = useRef(null)
  const certificateInputRef = useRef(null)
  const [profile, setProfile] = useState(emptyProfile)
  const [draft, setDraft] = useState(copyProfile(emptyProfile))
  const [draftName, setDraftName] = useState(user?.name || '')
  const [certificates, setCertificates] = useState([])
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoVersion, setPhotoVersion] = useState(0)
  const [emailDraft, setEmailDraft] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [phoneCode, setPhoneCode] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isPhotoUploading, setIsPhotoUploading] = useState(false)
  const [isCertificateUploading, setIsCertificateUploading] = useState(false)
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false)
  const [isPhoneRequesting, setIsPhoneRequesting] = useState(false)
  const [isPhoneConfirming, setIsPhoneConfirming] = useState(false)
  const [phoneCodeSent, setPhoneCodeSent] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [emailMessage, setEmailMessage] = useState('')
  const [phoneMessage, setPhoneMessage] = useState('')

  useEffect(() => {
    let active = true
    api.get('/profile')
      .then(({ user: account, profile: savedProfile, certificates: savedCertificates }) => {
        if (!active) return
        setProfile(savedProfile)
        setDraft(copyProfile(savedProfile))
        setDraftName(account.name)
        setEmailDraft(account.email)
        setCertificates(savedCertificates)
        updateUser(account)
      })
      .catch((loadError) => {
        if (active) setError(loadError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [updateUser])

  useEffect(() => {
    let active = true
    let objectUrl
    if (!profile.hasPhoto) return undefined

    api.getFile('/profile/photo')
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        if (active) setPhotoUrl(objectUrl)
        else URL.revokeObjectURL(objectUrl)
      })
      .catch((photoError) => {
        if (active && photoError.status !== 404) setError(photoError.message)
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [profile.hasPhoto, photoVersion])

  function beginEditing() {
    setDraft(copyProfile(profile))
    setDraftName(user?.name || '')
    setIsEditing(true)
    setError('')
    setMessage('')
  }

  function cancelEditing() {
    setDraft(copyProfile(profile))
    setDraftName(user?.name || '')
    setIsEditing(false)
    setError('')
  }

  function updateEntry(section, index, field, value) {
    setDraft((current) => ({
      ...current,
      [section]: current[section].map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    }))
  }

  function addEntry(section) {
    const definition = sectionDefinitions.find((item) => item.key === section)
    const newEntry = Object.fromEntries(
      definition.fields.filter((field) => field.type !== 'textarea').map((field) => [field.key, '']),
    )
    if (definition.fields.some((field) => field.key === 'description')) newEntry.description = ''
    setDraft((current) => ({ ...current, [section]: [...current[section], newEntry] }))
  }

  function removeEntry(section, index) {
    setDraft((current) => ({
      ...current,
      [section]: current[section].filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  async function saveProfile(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSaving(true)
    try {
      const { user: savedUser, profile: savedProfile } = await api.put('/profile', {
        name: draftName,
        ...draft,
      })
      setProfile((current) => ({ ...savedProfile, hasPhoto: current.hasPhoto }))
      setDraft(copyProfile(savedProfile))
      setPhoneCode('')
      setPhoneCodeSent(false)
      setPhoneMessage('')
      updateUser(savedUser)
      setIsEditing(false)
      setMessage('Your profile has been saved.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  async function uploadPhoto(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    setMessage('')
    setIsPhotoUploading(true)
    try {
      const formData = new FormData()
      formData.append('photo', file)
      await api.upload('/profile/photo', formData)
      setProfile((current) => ({ ...current, hasPhoto: true }))
      setPhotoVersion((version) => version + 1)
      setMessage('Your profile photo has been updated.')
    } catch (uploadError) {
      setError(uploadError.message)
    } finally {
      setIsPhotoUploading(false)
      event.target.value = ''
    }
  }

  async function removePhoto() {
    setError('')
    setMessage('')
    try {
      await api.delete('/profile/photo')
      setPhotoUrl('')
      setProfile((current) => ({ ...current, hasPhoto: false }))
      setPhotoVersion((version) => version + 1)
      setMessage('Your profile photo has been removed.')
    } catch (removeError) {
      setError(removeError.message)
    }
  }

  async function uploadCertificate(event) {
    event.preventDefault()
    const file = certificateInputRef.current?.files?.[0]
    if (!file) return
    setError('')
    setMessage('')
    setIsCertificateUploading(true)
    try {
      const formData = new FormData()
      formData.append('certificate', file)
      const { certificate } = await api.upload('/profile/certificates', formData)
      setCertificates((current) => [certificate, ...current])
      certificateInputRef.current.value = ''
      setMessage('Your certificate has been uploaded.')
    } catch (uploadError) {
      setError(uploadError.message)
    } finally {
      setIsCertificateUploading(false)
    }
  }

  async function downloadCertificate(certificate) {
    setError('')
    try {
      const file = await api.getFile(`/profile/certificates/${certificate.id}/file`)
      const objectUrl = URL.createObjectURL(file)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = certificate.name
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (downloadError) {
      setError(downloadError.message)
    }
  }

  async function removeCertificate(certificateId) {
    setError('')
    try {
      await api.delete(`/profile/certificates/${certificateId}`)
      setCertificates((current) => current.filter((item) => item.id !== certificateId))
      setMessage('The certificate has been removed.')
    } catch (removeError) {
      setError(removeError.message)
    }
  }

  async function requestEmailChange(event) {
    event.preventDefault()
    setError('')
    setEmailMessage('')
    setIsEmailSubmitting(true)
    try {
      const result = await api.post('/profile/email-change', {
        email: emailDraft,
        currentPassword,
      })
      setEmailMessage(result.message)
      setCurrentPassword('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsEmailSubmitting(false)
    }
  }

  async function requestPhoneVerification() {
    setError('')
    setPhoneMessage('')
    setIsPhoneRequesting(true)
    try {
      const result = await api.post('/profile/phone-verification', {})
      setPhoneCodeSent(true)
      setPhoneCode('')
      setPhoneMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsPhoneRequesting(false)
    }
  }

  async function confirmPhoneVerification(event) {
    event.preventDefault()
    setError('')
    setPhoneMessage('')
    setIsPhoneConfirming(true)
    try {
      const result = await api.post('/profile/phone-verification/confirm', { code: phoneCode })
      setProfile((current) => ({ ...current, phoneVerified: result.phoneVerified }))
      setPhoneCode('')
      setPhoneCodeSent(false)
      setPhoneMessage(result.message)
    } catch (verificationError) {
      setError(verificationError.message)
    } finally {
      setIsPhoneConfirming(false)
    }
  }

  const initial = user?.name?.charAt(0)?.toUpperCase() || '?'

  return (
    <div className="profile-page">
      <Navbar />
      <main className="profile-content">
        <Link className="profile-back-link" to="/dashboard">Back to dashboard</Link>
        <header className="profile-heading">
          <div>
            <p>ACCOUNT</p>
            <h1>Your profile</h1>
            <span>Keep your experience, education, and credentials together.</span>
          </div>
          {!isEditing && !isLoading && (
            <button className="profile-primary-button" type="button" onClick={beginEditing}>
              Edit profile
            </button>
          )}
        </header>

        {error && <p className="profile-alert profile-alert-error" role="alert">{error}</p>}
        {message && <p className="profile-alert profile-alert-success" role="status">{message}</p>}

        {isLoading ? (
          <p className="profile-loading" role="status">Loading your profile…</p>
        ) : (
          <>
            <section className="profile-card profile-identity" aria-label="Profile photo and account">
              <div className="profile-photo-wrap">
                {photoUrl ? (
                  <img className="profile-photo" src={photoUrl} alt={`${user?.name || 'Your'} profile`} />
                ) : (
                  <div className="profile-avatar" aria-hidden="true">{initial}</div>
                )}
                <input
                  ref={photoInputRef}
                  className="profile-visually-hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={uploadPhoto}
                />
                <button
                  className="profile-secondary-button"
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={isPhotoUploading}
                >
                  {isPhotoUploading ? 'Uploading…' : profile.hasPhoto ? 'Change photo' : 'Add photo'}
                </button>
                {profile.hasPhoto && (
                  <button className="profile-text-button" type="button" onClick={removePhoto}>Remove</button>
                )}
                <span className="profile-field-hint">JPG, PNG, or WebP. Max 5 MB.</span>
              </div>
              <div className="profile-identity-details">
                <div>
                  <span className="profile-label">Name</span>
                  <strong>{user?.name}</strong>
                </div>
                <div>
                  <span className="profile-label">Login email</span>
                  <strong>{user?.email}</strong>
                </div>
                <div>
                  <span className="profile-label">Phone</span>
                  <strong>
                    {profile.phone || 'Add a phone number'}
                    {profile.phone && (
                      <span className={`profile-phone-status${profile.phoneVerified ? ' is-verified' : ''}`}>
                        {profile.phoneVerified ? 'Verified' : 'Not verified'}
                      </span>
                    )}
                  </strong>
                </div>
              </div>
            </section>

            {isEditing && (
              <form className="profile-editor" onSubmit={saveProfile}>
                <section className="profile-section">
                  <div className="profile-section-heading">
                    <div>
                      <p className="profile-eyebrow">PERSONAL DETAILS</p>
                      <h2>Basic information</h2>
                    </div>
                  </div>
                  <div className="profile-form-grid">
                    <label className="profile-field">
                      Full name
                      <input
                        value={draftName}
                        onChange={(event) => setDraftName(event.target.value)}
                        maxLength={100}
                        required
                      />
                    </label>
                    <label className="profile-field">
                      Phone number
                      <input
                        type="tel"
                        value={draft.phone}
                        onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))}
                        maxLength={32}
                        placeholder="+14155552671"
                      />
                      <span className="profile-field-hint profile-phone-hint">
                        Include + and country code to verify by SMS.
                      </span>
                    </label>
                  </div>
                </section>

                {sectionDefinitions.map((section) => (
                  <section className="profile-section" key={section.key}>
                    <div className="profile-section-heading">
                      <div>
                        <p className="profile-eyebrow">YOUR BACKGROUND</p>
                        <h2>{section.title}</h2>
                        <span>{section.description}</span>
                      </div>
                      <button
                        className="profile-secondary-button"
                        type="button"
                        onClick={() => addEntry(section.key)}
                        disabled={draft[section.key].length >= 10}
                      >
                        Add {section.key === 'education' ? 'education' : section.key === 'experience' ? 'experience' : 'internship'}
                      </button>
                    </div>
                    {draft[section.key].length === 0 && (
                      <p className="profile-empty-section">No {section.title.toLowerCase()} added yet.</p>
                    )}
                    <div className="profile-entry-list">
                      {draft[section.key].map((entry, index) => (
                        <fieldset className="profile-entry" key={`${section.key}-${index}`}>
                          <legend>{section.title} {index + 1}</legend>
                          <button
                            className="profile-remove-entry"
                            type="button"
                            onClick={() => removeEntry(section.key, index)}
                          >
                            Remove
                          </button>
                          <div className="profile-form-grid">
                            {section.fields.map((field) => (
                              <label
                                className={`profile-field${field.wide ? ' profile-field-wide' : ''}`}
                                key={field.key}
                              >
                                {field.label}
                                {field.type === 'textarea' ? (
                                  <textarea
                                    rows={3}
                                    maxLength={2000}
                                    value={entry[field.key] || ''}
                                    onChange={(event) => updateEntry(section.key, index, field.key, event.target.value)}
                                  />
                                ) : (
                                  <input
                                    type={field.type || 'text'}
                                    value={entry[field.key] || ''}
                                    onChange={(event) => updateEntry(section.key, index, field.key, event.target.value)}
                                    maxLength={field.type === 'month' ? 7 : 160}
                                    required={field.required}
                                  />
                                )}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ))}
                    </div>
                  </section>
                ))}
                <div className="profile-form-actions">
                  <button className="profile-secondary-button" type="button" onClick={cancelEditing}>
                    Cancel
                  </button>
                  <button className="profile-primary-button" type="submit" disabled={isSaving}>
                    {isSaving ? 'Saving…' : 'Save profile'}
                  </button>
                </div>
              </form>
            )}

            {!isEditing && sectionDefinitions.map((section) => (
              <section className="profile-section profile-card" key={section.key}>
                <div className="profile-section-heading">
                  <div>
                    <h2>{section.title}</h2>
                    <span>{section.description}</span>
                  </div>
                </div>
                {profile[section.key].length ? (
                  <div className="profile-summary-list">
                    {profile[section.key].map((entry, index) => (
                      <article className="profile-summary-entry" key={`${section.key}-${index}`}>
                        <strong>{entry.institution || entry.role}</strong>
                        <span>
                          {section.key === 'education'
                            ? [entry.degree, entry.field].filter(Boolean).join(' · ')
                            : entry.company}
                        </span>
                        {(entry.startDate || entry.endDate) && (
                          <small>{[entry.startDate, entry.endDate].filter(Boolean).join(' — ')}</small>
                        )}
                        {entry.description && <p>{entry.description}</p>}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="profile-empty-section">No {section.title.toLowerCase()} added yet.</p>
                )}
              </section>
            ))}

            {!isEditing && (
              <section className="profile-section profile-card" aria-labelledby="profile-phone-title">
                <div className="profile-section-heading">
                  <div>
                    <p className="profile-eyebrow">OPTIONAL SECURITY</p>
                    <h2 id="profile-phone-title">Phone verification</h2>
                    <span>Verify your number by SMS using a one-time code.</span>
                  </div>
                  {profile.phone && profile.phoneVerified && (
                    <span className="profile-phone-status is-verified">Verified</span>
                  )}
                </div>
                <p className="profile-phone-value">{profile.phone || 'Add a phone number in Edit profile to get started.'}</p>
                {phoneMessage && <p className="profile-alert profile-alert-success" role="status">{phoneMessage}</p>}
                {profile.phone && !profile.phoneVerified && !phoneCodeSent && (
                  <button
                    className="profile-secondary-button"
                    type="button"
                    onClick={requestPhoneVerification}
                    disabled={isPhoneRequesting}
                  >
                    {isPhoneRequesting ? 'Sending code…' : 'Send SMS code'}
                  </button>
                )}
                {profile.phone && !profile.phoneVerified && phoneCodeSent && (
                  <form className="profile-phone-code-form" onSubmit={confirmPhoneVerification}>
                    <label className="profile-field">
                      6-digit SMS code
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        value={phoneCode}
                        onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                        required
                      />
                    </label>
                    <button className="profile-primary-button" type="submit" disabled={isPhoneConfirming}>
                      {isPhoneConfirming ? 'Verifying…' : 'Verify number'}
                    </button>
                    <button
                      className="profile-text-button"
                      type="button"
                      onClick={requestPhoneVerification}
                      disabled={isPhoneRequesting}
                    >
                      {isPhoneRequesting ? 'Sending…' : 'Send a new code'}
                    </button>
                  </form>
                )}
              </section>
            )}

            <section className="profile-section profile-card" aria-labelledby="profile-certificates-title">
              <div className="profile-section-heading">
                <div>
                  <p className="profile-eyebrow">CREDENTIALS</p>
                  <h2 id="profile-certificates-title">Certificates</h2>
                  <span>Upload certificates as private files visible only to you.</span>
                </div>
              </div>
              <form className="profile-upload-row" onSubmit={uploadCertificate}>
                <input
                  ref={certificateInputRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  aria-label="Choose a certificate PDF or image"
                  required
                />
                <button className="profile-secondary-button" type="submit" disabled={isCertificateUploading}>
                  {isCertificateUploading ? 'Uploading…' : 'Upload certificate'}
                </button>
                <span className="profile-field-hint">PDF, JPG, or PNG. Max 10 MB.</span>
              </form>
              {certificates.length ? (
                <ul className="profile-certificate-list">
                  {certificates.map((certificate) => (
                    <li key={certificate.id}>
                      <span className="profile-certificate-icon" aria-hidden="true">PDF</span>
                      <span className="profile-certificate-name">{certificate.name}</span>
                      <button type="button" className="profile-text-button" onClick={() => downloadCertificate(certificate)}>
                        Download
                      </button>
                      <button type="button" className="profile-text-button profile-danger-button" onClick={() => removeCertificate(certificate.id)}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="profile-empty-section">No certificates uploaded yet.</p>
              )}
            </section>

            <section className="profile-section profile-card" aria-labelledby="profile-email-title">
              <div className="profile-section-heading">
                <div>
                  <p className="profile-eyebrow">SECURITY</p>
                  <h2 id="profile-email-title">Change login email</h2>
                  <span>We will send a one-time code to the new address. Your current email stays active until verified.</span>
                </div>
              </div>
              {emailMessage && <p className="profile-alert profile-alert-success" role="status">{emailMessage}</p>}
              {emailMessage && (
                <Link className="profile-verification-link" to="/verify-email-change">
                  Enter the email code
                </Link>
              )}
              <form className="profile-email-form" onSubmit={requestEmailChange}>
                <label className="profile-field">
                  New email address
                  <input
                    type="email"
                    value={emailDraft}
                    onChange={(event) => setEmailDraft(event.target.value)}
                    autoComplete="email"
                    maxLength={254}
                    required
                  />
                </label>
                <div className="profile-field">
                  <label htmlFor="profile-current-password">Current password</label>
                  <PasswordInput
                    id="profile-current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </div>
                <button className="profile-secondary-button" type="submit" disabled={isEmailSubmitting}>
                  {isEmailSubmitting ? 'Sending…' : 'Send email code'}
                </button>
              </form>
            </section>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}

export default ProfilePage
