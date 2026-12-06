import { ArrowRight, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import './CTASection.css'

function CTASection() {
  return (
    <section className="landing-cta landing-reveal" aria-labelledby="cta-title">
      <span className="landing-cta-orbit landing-cta-orbit-one" aria-hidden="true" />
      <span className="landing-cta-orbit landing-cta-orbit-two" aria-hidden="true" />
      <span className="landing-cta-icon"><Sparkles size={21} aria-hidden="true" /></span>
      <p className="landing-cta-eyebrow">YOUR NEXT CHAPTER STARTS HERE</p>
      <h2 id="cta-title">Your next opportunity is waiting.</h2>
      <p>Take control of your career journey. Discover opportunities and organize every application with PathSprout.</p>
      <Link className="landing-cta-button" to="/register">Create Your Free Account <ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  )
}

export default CTASection
