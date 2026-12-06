import { useEffect } from 'react'
import { BookmarkCheck, Briefcase, ExternalLink, Search, ShieldCheck } from 'lucide-react'
import Navbar from '../components/layout/Navbar'
import SiteFooter from '../components/layout/SiteFooter'
import CTASection from '../components/home/CTASection'
import FeatureShowcase from '../components/home/FeatureShowcase'
import HeroSection from '../components/home/HeroSection'
import HowItWorks from '../components/home/HowItWorks'
import JobCategories from '../components/home/JobCategories'
import ProductShowcase from '../components/home/ProductShowcase'
import './LandingPage.css'

function LandingPage() {
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return undefined

    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('landing-revealed')
          observer.unobserve(entry.target)
        }
      })
    }, { threshold: 0.12 })

    document.querySelectorAll('.landing-reveal').forEach((section) => revealObserver.observe(section))
    return () => revealObserver.disconnect()
  }, [])

  return (
    <div className="landing-page">
      <Navbar />
      <main>
        <HeroSection />
        <section className="landing-benefits" aria-label="PathSprout benefits">
          <div><span className="benefit-icon benefit-purple"><Search size={18} aria-hidden="true" /></span><span><strong>Relevant listings</strong><small>Search connected job feeds</small></span></div>
          <div><span className="benefit-icon benefit-blue"><BookmarkCheck size={18} aria-hidden="true" /></span><span><strong>Simple tracking</strong><small>Keep your progress organized</small></span></div>
          <div><span className="benefit-icon benefit-coral"><ExternalLink size={18} aria-hidden="true" /></span><span><strong>Source-first applying</strong><small>Apply on the original posting</small></span></div>
          <div><span className="benefit-icon benefit-green"><ShieldCheck size={18} aria-hidden="true" /></span><span><strong>Your own workspace</strong><small>Private profile and records</small></span></div>
        </section>
        <JobCategories />
        <HowItWorks />
        <ProductShowcase />
        <FeatureShowcase />
        <section className="landing-about landing-reveal" id="about" aria-labelledby="about-title">
          <span className="landing-about-icon"><Briefcase size={21} aria-hidden="true" /></span>
          <p className="landing-eyebrow">ABOUT PATHSPROUT</p>
          <h2 id="about-title">Your Career Journey Starts Here.</h2>
          <p>
            PathSprout is a practical space to discover current openings and keep your application details organized.
            You choose where to apply, what to track, and when to take the next step.
          </p>
          <span className="landing-about-tagline">Discover Opportunities. Grow Your Future.</span>
        </section>
        <CTASection />
      </main>
      <SiteFooter />
    </div>
  )
}

export default LandingPage
