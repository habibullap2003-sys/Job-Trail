const remotiveProvider = require('./remotive')
const arbeitnowProvider = require('./arbeitnow')
const adzunaProvider = require('./adzuna')

function getEnabledProviders() {
  return [
    { name: 'Remotive', getJobs: remotiveProvider.getJobs },
    ...(arbeitnowProvider.isEnabled()
      ? [{ name: 'Arbeitnow', getJobs: arbeitnowProvider.getJobs }]
      : []),
    ...(adzunaProvider.isEnabled()
      ? [{ name: 'Adzuna', getJobs: adzunaProvider.getJobs }]
      : []),
  ]
}

module.exports = { getEnabledProviders }
