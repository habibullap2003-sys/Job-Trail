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
          Apply through the original listing, then keep your progress up to date in JobTrail.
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

      <div className="product-preview" aria-label="Static JobTrail dashboard preview with illustrative sample content">
        <div className="product-preview-sidebar">
          <span className="product-preview-brand"><span className="product-preview-mark"><Briefcase size={14} /></span>JobTrail</span>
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
            <span className="product-preview-static-badge">STATIC PREVIEW</span>
          </div>
          <div className="product-preview-stats">
            <div><span>Applications</span><strong>—</strong></div>
            <div><span>Applied</span><strong>—</strong></div>
            <div><span>Interviews</span><strong>—</strong></div>
            <div><span>Offers</span><strong>—</strong></div>
          </div>
          <div className="product-preview-list">
            <div className="product-preview-list-heading"><strong>My applications</strong><span>Illustrative sample</span></div>
            <div className="product-preview-sample-row">
              <span className="product-preview-company-mark">S</span>
              <span className="product-preview-role"><strong>Software Engineer</strong><small>Example employer · Sample role</small></span>
              <span className="product-preview-status">Applied</span>
            </div>
            <div className="product-preview-sample-row">
              <span className="product-preview-company-mark product-preview-company-blue">D</span>
              <span className="product-preview-role"><strong>Product Designer</strong><small>Example employer · Sample role</small></span>
              <span className="product-preview-status product-preview-status-saved">Saved</span>
            </div>
          </div>
          <p className="product-preview-disclaimer">Sample content only; no real user data or live statistics are shown.</p>
        </div>
      </div>
      <p className="product-feature-note">
        Standalone saved-job views, interview reminders, and analytics are not available in the current app.
      </p>
    </section>
  )
}

export default ProductShowcase
