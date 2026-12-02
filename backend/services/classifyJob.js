const taxonomy = require('../../shared/job-taxonomy.json')

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function includesPhrase(text, normalizedPhrase) {
  return normalizedPhrase.length > 1 && ` ${text} `.includes(` ${normalizedPhrase} `)
}

const taxonomyEntries = taxonomy.industries.flatMap((industry) => (
  industry.subcategories.map((subcategory) => ({
    industryId: industry.id,
    subcategoryId: subcategory.id,
    name: normalizeText(subcategory.name),
    jobTitles: subcategory.jobTitles.map(normalizeText),
    keywords: subcategory.keywords.map(normalizeText),
  }))
))

function classifyJob(job) {
  const title = normalizeText(job.title)
  const category = normalizeText(job.category)
  const tags = Array.isArray(job.tags) ? job.tags.map(normalizeText) : []
  const matches = []

  for (const subcategory of taxonomyEntries) {
    let titleScore = 0
    let categoryScore = 0
    let tagScore = 0
    for (const jobTitle of subcategory.jobTitles) {
      if (includesPhrase(title, jobTitle)) {
        titleScore = Math.max(titleScore, 100 + jobTitle.length)
      }
    }
    if (includesPhrase(title, subcategory.name)) {
      titleScore = Math.max(titleScore, 85 + subcategory.name.length)
    }
    for (const keyword of subcategory.keywords) {
      if (includesPhrase(title, keyword)) {
        titleScore = Math.max(titleScore, 75 + keyword.length)
      }
      if (includesPhrase(category, keyword) || includesPhrase(category, subcategory.name)) {
        categoryScore = Math.max(categoryScore, 60 + keyword.length)
      }
      if (tags.some((tag) => includesPhrase(tag, keyword) || includesPhrase(tag, subcategory.name))) {
        tagScore = Math.max(tagScore, 50 + keyword.length)
      }
    }
    if (includesPhrase(category, subcategory.name)) {
      categoryScore = Math.max(categoryScore, 60 + subcategory.name.length)
    }
    const score = titleScore + categoryScore + tagScore
    if (score >= 60) {
      matches.push({
        industryId: subcategory.industryId,
        subcategoryId: subcategory.subcategoryId,
        score,
        titleScore,
      })
    }
  }

  matches.sort((left, right) => right.score - left.score)
  const winner = matches[0]
  if (!winner || (matches[1] && matches[1].score === winner.score)) {
    return { industryId: null, subcategoryId: null, confidence: null }
  }
  return {
    industryId: winner.industryId,
    subcategoryId: winner.subcategoryId,
    confidence: winner.titleScore >= 100 ? 'high' : 'medium',
  }
}

module.exports = { classifyJob }
