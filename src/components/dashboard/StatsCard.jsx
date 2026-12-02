import './StatsCard.css'

function StatsCard({ title, count, icon: Icon, tone = 'violet' }) {
  return (
    <article className={`stats-card stats-card-${tone}`}>
      <div className="stats-card-top">
        <h2>{title}</h2>
        {Icon && <span className="stats-card-icon"><Icon size={17} aria-hidden="true" /></span>}
      </div>
      <p>{count}</p>
      <span className="stats-card-caption">In your tracker</span>
    </article>
  )
}

export default StatsCard