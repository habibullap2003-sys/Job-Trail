import {
  ArrowRight,
  Briefcase,
  ClipboardList,
  LayoutDashboard,
  Search,
  UserRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import './ProductShowcase.css'

function ProductShowcase() {
  const { user } = useAuth()

  return (
    <section className="product-showcase landing-reveal" aria-labelledby="product-title">
      <div className="product-showcase-copy">
        <p className="landing-eyebrow">YOUR SEARCH, BETTER ORGANIZED</p>
        <h2 id="product-title">Your entire job search. One workspace.</h2>
        <p>
          Get a clear view of your saved opportunities and application statuses in one easy-to-use tracker.
          Apply through the original listing, then keep your progress up to date in PathSprout.
        </p>
        <ul>
          <li><span>✓</span> Search and filter your tracked applications</li>
          <li><span>✓</span> Keep job links and notes close at hand</li>
          <li><span>✓</span> Update application statuses as you go</li>
        </ul>
        <Link className="product-showcase-link" to={user ? '/dashboard' : '/login'}>
          {user ? 'Open your dashboard' : 'Sign in to view your dashboard'} <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      <div
        className="product-preview"
        role="img"
        aria-label="Illustrative PathSprout dashboard layout with no sample job or user data"
      >
        <div className="product-preview-sidebar">
          <span className="product-preview-brand"><span className="product-preview-mark"><Briefcase size={14} /></span>PathSprout</span>
          <span className="product-preview-nav product-preview-nav-active"><LayoutDashboard size={14} />Overview</span>
          <span className="product-preview-nav"><Search size={14} />Explore Jobs</span>
          <span className="product-preview-nav"><ClipboardList size={14} />My Applications</span>
          <span className="product-preview-nav"><UserRound size={14} />My Profile</span>
          <span className="product-preview-sidebar-note">Current workspace preview</span>
        </div>
        <div className="product-preview-main">
          <div className="product-preview-topline">
            <div>
              <span className="product-preview-eyebrow">YOUR CAREER JOURNEY</span>
              <h3>Application overview</h3>
            </div>
            <span className="product-preview-static-badge">PREVIEW</span>
          </div>
          <div className="product-preview-empty">
            <ClipboardList size={24} aria-hidden="true" />
            <strong>Your applications, in one place</strong>
            <span>Sign in to view your own saved jobs and application progress.</span>
          </div>
          <p className="product-preview-disclaimer">Illustrative layout; no sample jobs or account statistics.</p>
        </div>
      </div>
      <p className="product-feature-note">
        Saved listings and application statuses are managed in your tracker. Independent reminders and analytics are not currently available.
      </p>
    </section>
  )
}

export default ProductShowcase
