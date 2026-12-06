import { ArrowUpRight, BookmarkCheck, ShieldCheck, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import Logo from '../brand/Logo'
import './AuthLayout.css'

function AuthLayout({ children }) {
  return (
    <main className="auth-page">
      <aside className="auth-showcase">
        <div className="auth-showcase-backdrop" aria-hidden="true" />
        <Logo className="auth-showcase-logo" />
        <div className="auth-showcase-copy">
          <p className="auth-showcase-eyebrow"><Sparkles size={14} /> YOUR NEXT CHAPTER, IN VIEW</p>
          <h1>Make your job search feel more <span>manageable.</span></h1>
          <p>Discover opportunities, keep your applications together, and take each next step with confidence.</p>
          <div className="auth-showcase-points">
            <span><BookmarkCheck size={17} /> Track every opportunity</span>
            <span><ShieldCheck size={17} /> Keep your profile in one place</span>
          </div>
        </div>
        <div className="auth-showcase-card" aria-hidden="true">
          <span className="auth-showcase-card-icon"><BookmarkCheck size={17} /></span>
          <span><strong>Your search, in one view</strong><small>Explore · Save · Track · Grow</small></span>
          <ArrowUpRight size={16} />
        </div>
        <p className="auth-showcase-note">A clear view of every opportunity, all in one place.</p>
      </aside>
      <section className="auth-form-shell">
        <Logo className="auth-mobile-brand" />
        {children}
        <footer className="auth-footer">
          <span>© {new Date().getFullYear()} PathSprout</span>
          <span><Link to="/privacy-policy">Privacy</Link><Link to="/terms">Terms</Link></span>
        </footer>
      </section>
    </main>
  )
}

export default AuthLayout
