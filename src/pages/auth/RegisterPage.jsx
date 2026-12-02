import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import AuthLayout from '../../components/layout/AuthLayout'
import PasswordInput from '../../components/forms/PasswordInput'

function RegisterPage() {
  const { register, connectionError } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')
    try {
      await register({ name, email, password })
      navigate('/dashboard', { replace: true })
    } catch (registerError) {
      setError(registerError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <section className="auth-card" aria-labelledby="register-title">
        <p className="auth-eyebrow">START YOUR JOURNEY</p>
        <h1 id="register-title">Create your account</h1>
        <p className="auth-description">A clear view of every opportunity, all in one place.</p>
        {(error || connectionError) && (
          <p className="auth-error" role="alert">{error || connectionError}</p>
        )}
        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            Your name
            <input
              type="text"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
            />
          </label>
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
          <div className="auth-password-field">
            <label htmlFor="register-password">Password</label>
            <PasswordInput
              id="register-password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={12}
              maxLength={72}
              required
            />
            <span className="field-hint">Use at least 12 characters.</span>
          </div>
          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p className="auth-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
        <p className="auth-legal-copy">
          By creating an account, you agree to our <Link to="/terms">Terms &amp; Conditions</Link> and <Link to="/privacy-policy">Privacy Policy</Link>.
        </p>
      </section>
    </AuthLayout>
  )
}

export default RegisterPage
