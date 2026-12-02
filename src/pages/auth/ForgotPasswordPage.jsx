import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { api } from '../../services/api'

function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')
    setMessage('')
    try {
      const result = await api.post('/auth/forgot-password', { email })
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <section className="auth-card" aria-labelledby="forgot-password-title">
        <p className="auth-eyebrow">ACCOUNT RECOVERY</p>
        <h1 id="forgot-password-title">Forgot your password?</h1>
        <p className="auth-description">Enter your account email and we’ll send a reset link if it matches an account.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-success" role="status">{message}</p>}
        {!message && (
          <form className="auth-form" onSubmit={handleSubmit}>
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Sending link…' : 'Send reset link'}
            </button>
          </form>
        )}
        <p className="auth-switch">
          Remembered your password? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </AuthLayout>
  )
}

export default ForgotPasswordPage
