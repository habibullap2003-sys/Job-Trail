import {
  ArrowRight,
  Briefcase,
  Code2,
  Factory,
  FlaskConical,
  GraduationCap,
  Layers,
  Laptop,
  Palette,
  Wrench,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import './JobCategories.css'

const categories = [
  { title: 'Software Development', description: 'Build tools and products people use.', industryId: 'it-software', subcategoryId: 'software-development', icon: Code2, tone: 'purple' },
  { title: 'Frontend & React', description: 'Create fast, polished web experiences.', industryId: 'it-software', subcategoryId: 'frontend-react', icon: Layers, tone: 'blue' },
  { title: 'Full Stack Development', description: 'Work across the product stack.', industryId: 'it-software', subcategoryId: 'full-stack', icon: Laptop, tone: 'coral' },
  { title: 'UI Developer', description: 'Bring thoughtful interfaces to life.', industryId: 'it-software', subcategoryId: 'frontend-react', icon: Palette, tone: 'lavender' },
  { title: 'Chemical Engineering', description: 'Explore process and materials roles.', industryId: 'chemical-engineering', subcategoryId: 'chemical-engineering-roles', icon: FlaskConical, tone: 'teal' },
  { title: 'Process Engineering', description: 'Improve systems and production flows.', industryId: 'chemical-engineering', subcategoryId: 'process-engineering', icon: Factory, tone: 'amber' },
  { title: 'Graduate Engineer Trainee', description: 'Find an early-career engineering path.', industryId: 'engineering-core', subcategoryId: 'graduate-engineer', icon: GraduationCap, tone: 'blue' },
  { title: 'Apprenticeships', description: 'Learn while gaining practical experience.', industryId: 'apprenticeships-graduate', subcategoryId: 'apprenticeship', employmentType: 'Apprenticeship', icon: Wrench, tone: 'coral' },
  { title: 'Internships', description: 'Build experience and explore your field.', employmentType: 'Internship', query: 'internship', icon: Briefcase, tone: 'purple' },
]

function JobCategories() {
  function categoryLink({ industryId, subcategoryId, employmentType, query }) {
    const parameters = new URLSearchParams()
    if (industryId) parameters.set('industryId', industryId)
    if (subcategoryId) parameters.set('subcategoryId', subcategoryId)
    if (employmentType) parameters.set('employmentType', employmentType)
    if (query) parameters.set('search', query)
    return `/jobs?${parameters}`
  }

  return (
    <section className="landing-section landing-categories landing-reveal" aria-labelledby="categories-title">
      <div className="landing-section-heading">
        <p className="landing-eyebrow">FIND YOUR DIRECTION</p>
        <h2 id="categories-title">Explore opportunities that match your ambition</h2>
        <p>Find opportunities across different industries and career paths.</p>
      </div>
      <div className="landing-category-grid">
        {categories.map(({ title, description, icon: Icon, tone, ...filters }) => (
          <Link
            className={`landing-category landing-category-${tone}`}
            key={title}
            to={categoryLink(filters)}
          >
            <span className="landing-category-icon"><Icon size={20} aria-hidden="true" /></span>
            <span className="landing-category-copy"><strong>{title}</strong><small>{description}</small></span>
            <ArrowRight className="landing-category-arrow" size={16} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  )
}

export default JobCategories
