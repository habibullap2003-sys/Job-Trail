import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import Logo from '../brand/Logo'
import './SiteFooter.css'

function SiteFooter() {
  return (
    <footer className="site-footer" id="contact">
      <div className="site-footer-main">
        <div className="site-footer-brand">
          <Logo compact />
          <p>Your Career Journey Starts Here.</p>
          <span>Discover Opportunities. Grow Your Future.</span>
        </div>
        <div className="site-footer-links">
          <div>
            <h2>Explore</h2>
            <Link to="/jobs">Active jobs</Link>
            <Link to="/#how-it-works">How it works</Link>
            <Link to="/#about">About us</Link>
          </div>
          <div>
            <h2>Your account</h2>
            <Link to="/login">Sign in</Link>
            <Link to="/register">Create account</Link>
          </div>
          <div>
            <h2>Legal</h2>
            <Link to="/privacy-policy">Privacy policy</Link>
            <Link to="/terms">Terms &amp; conditions</Link>
            <a className="site-footer-contact" href="#contact-details">Contact <ArrowUpRight size={13} aria-hidden="true" /></a>
          </div>
        </div>
      </div>
      <div className="site-footer-bottom">
        <p>© {new Date().getFullYear()} PathSprout. All rights reserved.</p>
        <p id="contact-details">Official contact details will be added before public launch.</p>
      </div>
    </footer>
  )
}

export default SiteFooter
