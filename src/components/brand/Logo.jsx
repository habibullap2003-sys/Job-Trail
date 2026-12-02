import { Link } from 'react-router-dom'
import './Logo.css'

function Logo({ className = '', to = '/', compact = false }) {
  return (
    <Link className={`brand-logo ${compact ? 'brand-logo-compact' : ''} ${className}`.trim()} to={to} aria-label="JobTrail home">
      <svg className="brand-logo-mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M20 3.5c-7.5 0-13.5 5.8-13.5 13.1 0 9.2 13.5 20 13.5 20s13.5-10.8 13.5-20C33.5 9.3 27.5 3.5 20 3.5Z" fill="currentColor" />
        <path d="M13.5 20h5l3-6 4 12 2.5-6H30" stroke="white" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="13.5" cy="20" r="1.2" fill="white" />
      </svg>
      <span className="brand-logo-wordmark">Job<span>Trail</span></span>
    </Link>
  )
}

export default Logo
