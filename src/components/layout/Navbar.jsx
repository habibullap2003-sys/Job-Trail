import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import Logo from '../brand/Logo'
import './Navbar.css'

const links = [
  { to: '/', label: 'Home' },
  { to: '/jobs', label: 'Explore jobs' },
  { to: '/#how-it-works', label: 'How it works' },
  { to: '/#about', label: 'About Us' },
]

function Navbar({ variant = 'default' }) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [error, setError] = useState('')
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const accountMenuRef = useRef(null)
  const accountButtonRef = useRef(null)
  const mobileButtonRef = useRef(null)

  useEffect(() => {
    if (!isAccountMenuOpen && !isMobileMenuOpen) return undefined

    function handlePointerDown(event) {
      if (!accountMenuRef.current?.contains(event.target)) setIsAccountMenuOpen(false)
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false)
        setIsMobileMenuOpen(false)
        accountButtonRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isAccountMenuOpen, isMobileMenuOpen])

  async function handleLogout() {
    setError('')
    try {
      await logout()
      setIsAccountMenuOpen(false)
      setIsMobileMenuOpen(false)
    } catch (logoutError) {
      setError(logoutError.message)
    }
  }

  return (
    <header className={`site-header ${variant === 'workspace' ? 'site-header-workspace' : ''}`}>
      <nav className="navbar" aria-label="Primary navigation">
        <Logo className="navbar-brand" />
        <div className={`navbar-links ${isMobileMenuOpen ? 'navbar-links-open' : ''}`} id="primary-navigation">
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              aria-current={(
                (link.to === '/' && location.pathname === '/' && !location.hash)
                || (link.to === '/jobs' && location.pathname === '/jobs')
                || (link.to !== '/' && link.to !== '/jobs' && location.pathname === '/' && location.hash === link.to.slice(1))
              ) ? 'page' : undefined}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          {user && (
            <>
              <Link className="navbar-mobile-link" to="/dashboard" onClick={() => setIsMobileMenuOpen(false)}>Dashboard</Link>
              <Link className="navbar-mobile-link" to="/profile" onClick={() => setIsMobileMenuOpen(false)}>Profile</Link>
              <Link className="navbar-mobile-link" to="/alerts" onClick={() => setIsMobileMenuOpen(false)}>Job alerts</Link>
              {user.role === 'admin' && (
                <Link className="navbar-mobile-link" to="/admin/jobs" onClick={() => setIsMobileMenuOpen(false)}>Admin review</Link>
              )}
            </>
          )}
          {!user && (
            <>
              <Link className="navbar-mobile-link" to="/login" onClick={() => setIsMobileMenuOpen(false)}>Login</Link>
              <Link className="navbar-mobile-link navbar-mobile-cta" to="/register" onClick={() => setIsMobileMenuOpen(false)}>Get Started</Link>
            </>
          )}
        </div>
        {user ? (
          <div className="navbar-actions user-info">
            <span>Welcome back, {user.name}</span>
            <div className="account-menu-wrapper" ref={accountMenuRef}>
              <button
                ref={accountButtonRef}
                type="button"
                className="avatar-trigger"
                aria-label="Open profile menu"
                aria-expanded={isAccountMenuOpen}
                aria-controls="account-menu"
                onClick={() => setIsAccountMenuOpen((isOpen) => !isOpen)}
              >
                <span className="avatar" aria-hidden="true">{user.name?.charAt(0)?.toUpperCase()}</span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
              <div className="account-menu" id="account-menu" hidden={!isAccountMenuOpen}>
                <div className="account-menu-profile">
                  <span className="account-menu-label">Profile</span>
                  <strong>{user.name}</strong>
                  <span className="account-menu-email">{user.email}</span>
                </div>
                <div className="account-menu-actions">
                  <Link className="account-menu-action" to="/profile" onClick={() => setIsAccountMenuOpen(false)}>
                    <UserRound size={18} aria-hidden="true" />
                    <span>Profile</span>
                  </Link>
                  <Link className="account-menu-action" to="/dashboard" onClick={() => setIsAccountMenuOpen(false)}>
                    <LayoutDashboard size={18} aria-hidden="true" />
                    <span>Dashboard</span>
                  </Link>
                  <Link className="account-menu-action" to="/alerts" onClick={() => setIsAccountMenuOpen(false)}>
                    <Bell size={18} aria-hidden="true" />
                    <span>Job alerts</span>
                  </Link>
                  {user.role === 'admin' && (
                    <Link className="account-menu-action" to="/admin/jobs" onClick={() => setIsAccountMenuOpen(false)}>
                      <ShieldCheck size={18} aria-hidden="true" />
                      <span>Admin review</span>
                    </Link>
                  )}
                  <button type="button" className="account-menu-action account-menu-signout" onClick={handleLogout}>
                    <LogOut size={18} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="navbar-actions public-user-links">
            <Link to="/login">Login</Link>
            <Link className="navbar-get-started" to="/register">Get Started</Link>
          </div>
        )}
        {variant !== 'workspace' && (
          <button
            ref={mobileButtonRef}
            className="navbar-menu-toggle"
            type="button"
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="primary-navigation"
            onClick={() => setIsMobileMenuOpen((isOpen) => !isOpen)}
          >
            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        )}
      </nav>
      {error && <p className="navbar-error" role="alert">{error}</p>}
    </header>
  )
}

export default Navbar