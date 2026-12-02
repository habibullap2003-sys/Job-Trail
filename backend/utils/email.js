class EmailServiceError extends Error {
  constructor(message, statusCode) {
    super(message)
    this.name = 'EmailServiceError'
    this.statusCode = statusCode
  }
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

async function sendResendEmail({ to, subject, html, text }) {
  const apiKey = process.env.RESEND_API_KEY
  const sender = process.env.EMAIL_FROM
  if (!apiKey || apiKey.startsWith('replace_with_') || !sender) {
    throw new EmailServiceError('Resend email delivery is not configured', 503)
  }

  let response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: sender, to: [to], subject, html, text }),
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    throw new EmailServiceError('Resend email delivery request failed', 502)
  }

  if (!response.ok) {
    throw new EmailServiceError(`Resend returned HTTP ${response.status}`, 502)
  }
}

module.exports = { EmailServiceError, escapeHtml, sendResendEmail }
