import { ArrowRight, BriefcaseBusiness, CalendarDays, Check, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import './HeroSection.css'

function CareerIllustration() {
  return (
    <div className="hero-art" role="group" aria-label="Illustrative job search scene with sample interface cards">
      <div className="hero-art-orbit hero-art-orbit-one" />
      <div className="hero-art-orbit hero-art-orbit-two" />
      <span className="hero-art-spark hero-art-spark-one">✦</span>
      <span className="hero-art-spark hero-art-spark-two">✦</span>
      <div className="hero-person-illustration" aria-hidden="true">
        <svg viewBox="0 0 430 360" fill="none">
          <ellipse cx="215" cy="324" rx="144" ry="17" fill="#5546D8" fillOpacity=".08" />
          <circle cx="214" cy="171" r="143" fill="#F0EDFF" />
          <circle cx="327" cy="91" r="25" fill="#E5DEFF" />
          <circle cx="83" cy="222" r="17" fill="#DCEBFF" />
          <path d="M92 310c10-64 61-107 123-107s112 43 123 107v14H92v-14Z" fill="#3478F6" />
          <path d="M141 278c14-38 40-57 74-57 35 0 62 19 75 57l10 46H130l11-46Z" fill="#5546D8" />
          <path d="M189 211h52l14 36-39 37-41-37 14-36Z" fill="white" />
          <path d="M192 210c4 19 13 29 24 29s21-10 25-29v-22h-49v22Z" fill="#E8A887" />
          <path d="M168 134c0-35 22-57 51-57 32 0 53 24 53 58v20c0 38-23 64-53 64-31 0-51-28-51-65v-10Z" fill="#F3BE9F" />
          <path d="M163 144c-7-48 12-81 48-87 37-6 69 14 74 53 2 17-3 29-8 39l-11-34c-19 2-38-4-55-15-9 16-23 25-44 27l-4 17Z" fill="#30264B" />
          <path d="M176 154c7 4 14 4 20 0M226 154c7 4 14 4 20 0" stroke="#624354" strokeWidth="3" strokeLinecap="round" />
          <path d="M199 181c8 7 19 7 27 0" stroke="#C46C67" strokeWidth="3" strokeLinecap="round" />
          <path d="M123 281c20-17 42-25 66-28l30 28-33 43h-76l13-43Z" fill="#3478F6" />
          <path d="M306 280c-19-17-42-25-65-27l-30 28 33 43h75l-13-44Z" fill="#3478F6" />
          <rect x="123" y="265" width="184" height="13" rx="6.5" fill="#4B3CB8" />
          <path d="M148 278h134l-13 70h-108l-13-70Z" fill="#30264B" />
          <rect x="160" y="287" width="110" height="47" rx="5" fill="#F7F6FF" />
          <rect x="173" y="299" width="56" height="5" rx="2.5" fill="#C5BCF4" />
          <rect x="173" y="310" width="76" height="4" rx="2" fill="#E1DDF2" />
          <circle cx="248" cy="301" r="8" fill="#DDF5EA" />
          <path d="m244.5 301 2.2 2.2 4.3-5" stroke="#33A179" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      <Link className="hero-search-card" to="/jobs">
        <span className="hero-search-icon"><Search size={16} aria-hidden="true" /></span>
        <span><strong>Find your next role</strong><small>Role, skill, or location</small></span>
        <span className="hero-search-arrow"><ArrowRight size={14} aria-hidden="true" /></span>
      </Link>

      <div className="hero-job-card">
        <div className="hero-job-card-top">
          <span className="hero-job-mark"><BriefcaseBusiness size={15} aria-hidden="true" /></span>
          <span className="hero-sample-label">ILLUSTRATIVE</span>
        </div>
        <strong>Frontend developer</strong>
        <span className="hero-job-company">Sample role · Remote</span>
        <Link className="hero-job-tag" to="/jobs?search=frontend">Explore similar roles <ArrowRight size={11} aria-hidden="true" /></Link>
      </div>

      <div className="hero-status-card">
        <span className="hero-status-check"><Check size={14} aria-hidden="true" /></span>
        <span><strong>Application status</strong><small>Saved <b>→</b> Applied</small></span>
      </div>

      <div className="hero-reminder-card">
        <span className="hero-reminder-icon"><CalendarDays size={15} aria-hidden="true" /></span>
        <span><strong>Interview reminder</strong><small>Concept preview · Not available yet</small></span>
      </div>
      <p className="hero-preview-note">Illustrative concept only. No live job or personal data shown.</p>
    </div>
  )
}

function HeroSection() {
  return (
    <section className="hero-section landing-reveal">
      <div className="hero-copy">
        <p className="hero-eyebrow"><span /> YOUR CAREER JOURNEY STARTS HERE</p>
        <h1>
          Find Your <span className="hero-highlight-purple">Next Opportunity.</span>
          <br />
          Build Your <span className="hero-highlight-blue">Career Story.</span>
        </h1>
        <p className="hero-description">
          Discover exciting opportunities, apply smarter, and keep every step of your job search organized in one place.
        </p>
        <div className="hero-actions">
          <Link className="hero-button hero-button-primary" to="/jobs">Explore Jobs <ArrowRight size={16} /></Link>
          <Link className="hero-button hero-button-secondary" to="/register">Get Started Free</Link>
        </div>
        <p className="hero-supporting">One profile. Smarter applications. Better career tracking.</p>
      </div>
      <CareerIllustration />
    </section>
  )
}

export default HeroSection
