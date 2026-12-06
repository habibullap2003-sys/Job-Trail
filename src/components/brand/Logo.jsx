import { Link } from 'react-router-dom'
import './Logo.css'

function Logo({ className = '', to = '/', compact = false }) {
  return (
    <Link className={`brand-logo ${compact ? 'brand-logo-compact' : ''} ${className}`.trim()} to={to} aria-label="PathSprout home">
      <svg className="brand-logo-mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="36" height="36" rx="12" fill="currentColor" />
        <path d="M20 29V18" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M20 20C11.8 20 9.2 15.6 9.2 10.5c6.8-.2 11.2 2.8 10.8 9.5Z" fill="#CDEBD5" />
        <path d="M20 17.8c0-6.2 4.1-9.8 10.8-9.8.2 6.2-3.1 10.1-10.8 9.8Z" fill="white" />
        <path d="M14 30h12" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className="brand-logo-wordmark">Path<span>Sprout</span></span>
    </Link>
  )
}

export default Logo
