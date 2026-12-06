import { ArrowRight, Search, UserRound, Send, ChartNoAxesColumnIncreasing } from 'lucide-react'
import './HowItWorks.css'

const steps = [
  {
    number: '01',
    title: 'Discover Opportunities',
    description: 'Explore relevant job listings and open the original posting for current details.',
    icon: Search,
  },
  {
    number: '02',
    title: 'Create Your Profile',
    description: 'Save your professional details, education, experience, and certificates.',
    icon: UserRound,
  },
  {
    number: '03',
    title: 'Apply Smarter',
    description: 'Review requirements and apply directly through the employer’s official page.',
    icon: Send,
  },
  {
    number: '04',
    title: 'Track Everything',
    description: 'Update your application status and keep your progress organized.',
    icon: ChartNoAxesColumnIncreasing,
  },
]

function HowItWorks() {
  return (
    <section className="landing-section landing-how landing-reveal" id="how-it-works" aria-labelledby="how-title">
      <div className="landing-section-heading">
        <p className="landing-eyebrow">HOW PATHSPROUT WORKS</p>
        <h2 id="how-title">Your job search, made simpler.</h2>
        <p>Discover, apply, and track your opportunities in four clear steps.</p>
      </div>
      <div className="landing-steps">
        {steps.map(({ number, title, description, icon: Icon }, index) => (
          <article className="landing-step" key={number}>
            <div className="landing-step-top">
              <span className="landing-step-icon"><Icon size={19} aria-hidden="true" /></span>
              <span className="landing-step-number">{number}</span>
            </div>
            <h3>{title}</h3>
            <p>{description}</p>
            {index < steps.length - 1 && <ArrowRight className="landing-step-arrow" size={18} aria-hidden="true" />}
          </article>
        ))}
      </div>
      <p className="landing-steps-note">PathSprout links to the original employer posting. It does not prefill or submit applications.</p>
    </section>
  )
}

export default HowItWorks
