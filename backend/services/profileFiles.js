const fs = require('node:fs/promises')
const {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} = require('@aws-sdk/client-s3')

const storedFilenamePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:pdf|jpg|png|webp)$/
const r2VariableNames = [
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET',
]
let client

function getR2Configuration() {
  const values = r2VariableNames.map((name) => process.env[name])
  const configuredValues = values.filter(Boolean).length
  const storageMode = process.env.PROFILE_STORAGE || 'local'
  if (!['local', 'r2'].includes(storageMode)) {
    throw new Error('PROFILE_STORAGE must be either local or r2')
  }
  if (storageMode === 'local' && configuredValues === 0) return null
  if (storageMode !== 'r2') {
    throw new Error('Set PROFILE_STORAGE=r2 to use the configured R2 credentials')
  }
  if (configuredValues !== r2VariableNames.length) {
    throw new Error(`Configure all of the following variables to enable R2 storage: ${r2VariableNames.join(', ')}`)
  }
  return Object.fromEntries(r2VariableNames.map((name, index) => [name, values[index]]))
}

function getClient(configuration) {
  if (!client) {
    client = new S3Client({
      endpoint: `https://${configuration.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      region: 'auto',
      forcePathStyle: true,
      credentials: {
        accessKeyId: configuration.R2_ACCESS_KEY_ID,
        secretAccessKey: configuration.R2_SECRET_ACCESS_KEY,
      },
    })
  }
  return client
}

function isRemoteStorageEnabled() {
  return getR2Configuration() !== null
}

function getObjectKey(userId, filename) {
  if (!/^\d+$/.test(String(userId)) || !storedFilenamePattern.test(filename || '')) return null
  return `profiles/${userId}/${filename}`
}

async function storeProfileFile(userId, filename, file) {
  const configuration = getR2Configuration()
  if (!configuration) return
  const key = getObjectKey(userId, filename)
  if (!key || !Buffer.isBuffer(file.buffer)) {
    throw new Error('Profile upload is missing a valid filename or file buffer')
  }
  await getClient(configuration).send(new PutObjectCommand({
    Bucket: configuration.R2_BUCKET,
    Key: key,
    Body: file.buffer,
    ContentType: file.mimetype,
  }))
}

async function readProfileFile(userId, filename, localPath) {
  const configuration = getR2Configuration()
  if (!configuration) return fs.readFile(localPath)
  const key = getObjectKey(userId, filename)
  if (!key) throw new Error('Stored profile filename is invalid')
  const response = await getClient(configuration).send(new GetObjectCommand({
    Bucket: configuration.R2_BUCKET,
    Key: key,
  }))
  if (!response.Body) throw new Error('R2 returned an empty profile file')
  return Buffer.from(await response.Body.transformToByteArray())
}

async function removeProfileFile(userId, filename, localPath) {
  const configuration = getR2Configuration()
  if (!configuration) {
    try {
      await fs.unlink(localPath)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    return
  }
  const key = getObjectKey(userId, filename)
  if (!key) throw new Error('Stored profile filename is invalid')
  await getClient(configuration).send(new DeleteObjectCommand({
    Bucket: configuration.R2_BUCKET,
    Key: key,
  }))
}

module.exports = {
  getObjectKey,
  isRemoteStorageEnabled,
  readProfileFile,
  removeProfileFile,
  storeProfileFile,
}
