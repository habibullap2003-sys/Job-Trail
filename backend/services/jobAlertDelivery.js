const db = require('../db')
const { escapeHtml, sendResendEmail } = require('../utils/email')

const alertLockName = 'jobtrail_job_alert_delivery'
const checkInterval = 60 * 60 * 1000

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&')
}

function safeJobUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function buildAlertEmail(alert, jobs) {
  const rows = jobs.map((job) => {
    const url = safeJobUrl(job.application_url)
    if (!url) return ''
    const title = escapeHtml(String(job.title || 'Job opportunity'))
    const company = escapeHtml(String(job.company || ''))
    const location = escapeHtml(String(job.location || ''))
    return `<li><a href="${escapeHtml(url)}">${title}</a> at ${company}${location ? ` — ${location}` : ''}</li>`
  }).filter(Boolean)

  const name = escapeHtml(String(alert.name))
  const html = `<p>New opportunities for <strong>${name}</strong>:</p><ul>${rows.join('')}</ul><p>Review the original posting before applying. You can manage alerts from your JobTrail account.</p>`
  const text = [
    `New opportunities for ${alert.name}:`,
    ...jobs.flatMap((job) => {
      const url = safeJobUrl(job.application_url)
      return url ? [`${job.title} at ${job.company}${job.location ? ` — ${job.location}` : ''}`, url] : []
    }),
    'Review the original posting before applying.',
  ].join('\n')
  return { html, text }
}

async function findMatchingJobs(alert) {
  const conditions = [
    "j.status = 'active'",
    'd.job_catalog_id IS NULL',
    'j.created_at >= ?',
  ]
  const values = [alert.id, alert.created_at]
  if (alert.search_term) {
    const words = alert.search_term.trim().split(/\s+/).filter(Boolean)
    for (const word of words) {
      conditions.push("CONCAT_WS(' ', j.title, j.company, j.description, j.category, j.tags, j.location) LIKE ?")
      values.push(`%${escapeLike(word)}%`)
    }
  }
  if (alert.industry_id) {
    conditions.push('j.industry_id = ?')
    values.push(alert.industry_id)
  }
  if (alert.subcategory_id) {
    conditions.push('j.subcategory_id = ?')
    values.push(alert.subcategory_id)
  }
  if (alert.employment_type) {
    conditions.push('j.job_type LIKE ?')
    values.push(`%${escapeLike(alert.employment_type)}%`)
  }
  if (alert.location) {
    conditions.push('j.location LIKE ?')
    values.push(`%${escapeLike(alert.location)}%`)
  }

  const [jobs] = await db.execute(
    `SELECT j.id, j.title, j.company, j.location, j.application_url
     FROM job_catalog j
     LEFT JOIN job_alert_deliveries d ON d.job_catalog_id = j.id AND d.alert_id = ?
     WHERE ${conditions.join(' AND ')}
     ORDER BY j.published_at DESC, j.last_fetched_at DESC
     LIMIT 10`,
    values,
  )
  return jobs
}

async function processAlert(alert) {
  const jobs = await findMatchingJobs(alert)
  if (!jobs.length) {
    await db.execute(
      'UPDATE job_alerts SET last_checked_at = UTC_TIMESTAMP() WHERE id = ?',
      [alert.id],
    )
    return false
  }

  const { html, text } = buildAlertEmail(alert, jobs)
  try {
    await sendResendEmail({
      to: alert.email,
      subject: 'New opportunities from your JobTrail alert',
      html,
      text,
    })
  } catch (error) {
    await db.execute(
      'UPDATE job_alerts SET last_checked_at = UTC_TIMESTAMP() WHERE id = ?',
      [alert.id],
    )
    throw error
  }

  const placeholders = jobs.map(() => '(?, ?)').join(', ')
  await db.execute(
    `INSERT IGNORE INTO job_alert_deliveries (alert_id, job_catalog_id) VALUES ${placeholders}`,
    jobs.flatMap((job) => [alert.id, job.id]),
  )
  await db.execute(
    'UPDATE job_alerts SET last_checked_at = UTC_TIMESTAMP(), last_sent_at = UTC_TIMESTAMP() WHERE id = ?',
    [alert.id],
  )
  return true
}

async function runJobAlertDelivery() {
  const connection = await db.getConnection()
  let lockAcquired = false
  try {
    const [lockRows] = await connection.query('SELECT GET_LOCK(?, 0) AS acquired', [alertLockName])
    lockAcquired = Number(lockRows[0]?.acquired) === 1
    if (!lockAcquired) return { skipped: true, alerts: 0, deliveries: 0 }

    const [alerts] = await db.execute(
      `SELECT a.id, a.name, a.search_term, a.industry_id, a.subcategory_id, a.created_at,
              a.employment_type, a.location, a.frequency, u.email
       FROM job_alerts a
       JOIN users u ON u.id = a.user_id
       WHERE a.is_active = TRUE
         AND (
           a.last_checked_at IS NULL
           OR (a.frequency = 'daily' AND a.last_checked_at <= UTC_TIMESTAMP() - INTERVAL 1 DAY)
           OR (a.frequency = 'weekly' AND a.last_checked_at <= UTC_TIMESTAMP() - INTERVAL 7 DAY)
         )
       ORDER BY a.id
       LIMIT 200`,
    )

    let deliveries = 0
    for (const alert of alerts) {
      try {
        if (await processAlert(alert)) deliveries += 1
      } catch (error) {
        console.error(`Job alert ${alert.id} delivery failed:`, error)
      }
    }
    return { skipped: false, alerts: alerts.length, deliveries }
  } finally {
    if (lockAcquired) {
      try {
        await connection.query('SELECT RELEASE_LOCK(?)', [alertLockName])
      } finally {
        connection.release()
      }
    } else {
      connection.release()
    }
  }
}

function startJobAlertDelivery() {
  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      const result = await runJobAlertDelivery()
      if (!result.skipped && result.alerts) {
        console.info(`Checked ${result.alerts} job alert(s); delivered ${result.deliveries} digest(s)`)
      }
    } catch (error) {
      console.error('Job alert delivery failed:', error)
    } finally {
      running = false
    }
  }

  void run()
  const timer = setInterval(run, checkInterval)
  timer.unref()
  return timer
}

module.exports = { runJobAlertDelivery, startJobAlertDelivery, buildAlertEmail }
