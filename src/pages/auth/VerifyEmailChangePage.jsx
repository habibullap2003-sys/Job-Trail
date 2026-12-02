import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { useAuth } from '../../hooks/useAuth'
import { api } from '../../services/api'

function VerifyEmailChangePage() {
  const [searchParams] = useSearchParams()
  const { user, updateUser } = useAuth()
  const [email, setEmail] = useState(searchParams.get('email') || '')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  async function confirmEmail(event) {
    event.preventDefault()
    setError('')
    setIsLoading(true)
    try {
      const result = await api.post('/profile/email-change/confirm', { email, code })
      setMessage(result.message)
      if (user && result.email) updateUser({ email: result.email })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthLayout>
      <section className="auth-card" aria-labelledby="verify-email-title">
        <p className="auth-eyebrow">ACCOUNT SECURITY</p>
        <h1 id="verify-email-title">Verify your new email</h1>
        <p className="auth-description">
          Enter the 6-digit code sent to your new email address. The code expires in 10 minutes.
        </p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message ? (
          <>
            <p className="auth-success" role="status">{message}</p>
            <p className="auth-switch">
              <Link to={user ? '/profile' : '/login'}>{user ? 'Return to your profile' : 'Sign in'}</Link>
            </p>
          </>
        ) : (
          <form className="auth-form" onSubmit={confirmEmail}>
            <label>
              New email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
                required
              />
            </label>
            <label>
              Email verification code
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </label>
            <button type="submit" disabled={isLoading}>
              {isLoading ? 'Verifying…' : 'Verify email'}
            </button>
          </form>
        )}
      </section>
    </AuthLayout>
  )
}

export default VerifyEmailChangePage
