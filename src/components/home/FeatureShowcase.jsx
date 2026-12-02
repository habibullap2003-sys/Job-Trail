import {
  ExternalLink,
  FileText,
  Search,
  ShieldCheck,
  UserRound,
  Workflow,
} from 'lucide-react'
import './FeatureShowcase.css'

const features = [
  {
    icon: Search,
    title: 'Discover active jobs',
    description: 'Browse connected listings, refine your search, and open the original posting.',
  },
  {
    icon: Workflow,
    title: 'Track your applications',
    description: 'Save a role, mark it applied, and update its status as your search progresses.',
  },
  {
    icon: FileText,
    title: 'Keep details together',
    description: 'Search and filter tracked applications, with notes and links close at hand.',
  },
  {
    icon: UserRound,
    title: 'Build your profile',
    description: 'Organize your contact details, education, experience, internships, and certificates.',
  },
  {
    icon: ShieldCheck,
    title: 'Private profile files',
    description: 'Your profile photo and certificates are available through your signed-in account.',
  },
  {
    icon: ExternalLink,
    title: 'Apply at the source',
    description: 'Check the employer’s original posting for the latest requirements and application steps.',
  },
]

function FeatureShowcase() {
  return (
    <section className="landing-section landing-features landing-reveal" id="features" aria-labelledby="features-title">
      <div className="landing-section-heading">
        <p className="landing-eyebrow">DISCOVER. APPLY. TRACK. GROW.</p>
        <h2 id="features-title">A little more clarity at every step.</h2>
        <p>Simple, useful tools for discovering roles and keeping your application journey organized.</p>
      </div>
      <div className="landing-feature-grid">
        {features.map(({ icon: Icon, title, description }) => (
          <article className="landing-feature" key={title}>
            <span className="landing-feature-icon"><Icon size={20} aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{description}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

export default FeatureShowcase
