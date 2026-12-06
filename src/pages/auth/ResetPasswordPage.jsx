import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { api } from '../../services/api'
import PasswordInput from '../../components/forms/PasswordInput'

function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await api.post('/auth/reset-password', { token, password })
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <section className="auth-card" aria-labelledby="reset-password-title">
        <p className="auth-eyebrow">ACCOUNT RECOVERY</p>
        <h1 id="reset-password-title">Set a new password</h1>
        <p className="auth-description">Choose a new password for your PathSprout account.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message ? (
          <>
            <p className="auth-success" role="status">{message}</p>
            <p className="auth-switch"><Link to="/login">Sign in</Link></p>
          </>
        ) : token ? (
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-password-field">
              <label htmlFor="reset-password">New password</label>
              <PasswordInput
                id="reset-password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={12}
                maxLength={72}
                required
              />
              <span className="field-hint">Use at least 12 characters.</span>
            </div>
            <div className="auth-password-field">
              <label htmlFor="reset-password-confirm">Confirm new password</label>
              <PasswordInput
                id="reset-password-confirm"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={12}
                maxLength={72}
                required
              />
            </div>
            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Updating password…' : 'Reset password'}
            </button>
          </form>
        ) : (
          <>
            <p className="auth-error" role="alert">This reset link is missing its token.</p>
            <p className="auth-switch"><Link to="/forgot-password">Request another link</Link></p>
          </>
        )}
      </section>
    </AuthLayout>
  )
}

export default ResetPasswordPage
