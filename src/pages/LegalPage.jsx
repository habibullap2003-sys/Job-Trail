import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react'
import Navbar from '../components/layout/Navbar'
import SiteFooter from '../components/layout/SiteFooter'
import './LegalPage.css'

const legalContent = {
  '/privacy-policy': {
    icon: ShieldCheck,
    eyebrow: 'YOUR INFORMATION',
    title: 'Privacy policy',
    intro: 'This starter notice describes the information PathSprout currently uses. It needs owner contact details and local legal review before public launch.',
    sections: [
      {
        title: 'Information you add',
        body: 'PathSprout processes account details such as your name and email address, plus profile information you choose to provide (including phone number, education, experience, internships, profile photo, and certificates). If you use the application tracker, it stores the role, company, status, links, notes, and related details that you submit.',
      },
      {
        title: 'How information is used',
        body: 'The service uses account information to authenticate you, display your profile, and keep your application tracker available to you. If you create a job alert, its search criteria are used to find matching listings and your account email is used to send the digest at your selected frequency. You can pause or delete alerts at any time. Profile files are served through authenticated routes for the account that uploaded them. Session cookies are used to keep you signed in.',
      },
      {
        title: 'Service providers and job sources',
        body: 'A deployment may use Resend to send account emails and job-alert digests, and Twilio Verify to deliver phone verification codes when those services are configured. Job listings can come from Remotive or recruiter integrations. When you open an original job posting, you leave PathSprout and the destination site handles your visit under its own privacy practices.',
      },
      {
        title: 'Retention, requests, and contact',
        body: 'This draft does not define a retention period, deletion workflow, governing region, or official contact address. Those details must be confirmed by the PathSprout operator and added before public launch.',
      },
    ],
  },
  '/terms': {
    icon: FileText,
    eyebrow: 'USING PATHSPROUT',
    title: 'Terms & conditions',
    intro: 'These starter terms explain the current product at a high level. They are a draft, not legal advice, and require local legal review before public launch.',
    sections: [
      {
        title: 'Your account and information',
        body: 'Keep your sign-in details secure and provide information you are entitled to use. You remain responsible for the content you add to your profile, uploaded files, and application tracker.',
      },
      {
        title: 'Job listings and applications',
        body: 'Listings are supplied by external sources and may change or become unavailable. Check the original posting for current details and submit applications on the employer or source website. PathSprout does not guarantee a listing, interview, or employment outcome.',
      },
      {
        title: 'Ownership and user content',
        body: 'PathSprout’s original branding, interface, and site materials are reserved to their respective rights holders. You retain responsibility for the content you submit. Third-party names, listings, and materials remain with their respective owners.',
      },
      {
        title: 'Availability and missing legal details',
        body: 'The service is provided as available and may be updated. These draft terms do not specify governing law, dispute procedures, or an official support address; the PathSprout operator must provide and review those details before launch.',
      },
    ],
  },
}

function LegalPage() {
  const { pathname } = useLocation()
  const content = legalContent[pathname] || legalContent['/privacy-policy']
  const Icon = content.icon

  return (
    <div className="legal-page">
      <Navbar />
      <main className="legal-content">
        <Link className="legal-back-link" to="/"><ArrowLeft size={15} aria-hidden="true" /> Back to PathSprout</Link>
        <header className="legal-heading">
          <span className="legal-icon"><Icon size={22} aria-hidden="true" /></span>
          <p className="legal-eyebrow">{content.eyebrow}</p>
          <h1>{content.title}</h1>
          <p className="legal-intro">{content.intro}</p>
        </header>
        <div className="legal-draft-notice" role="note">
          Draft for review. Add the official PathSprout contact address, confirm data-retention practices and applicable region, and have these pages reviewed before publishing.
        </div>
        <div className="legal-sections">
          {content.sections.map((section) => (
            <section key={section.title}>
              <h2>{section.title}</h2>
              <p>{section.body}</p>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

export default LegalPage
