const { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } = require('node:crypto');

const SESSION_CACHE_LIMIT = 500;
const processedAssessments = new Map();

function deriveSessionKey(apiKey) {
  return createHmac('sha256', apiKey).update('king-study-session-v1').digest();
}

function sessionError(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function createSessionToken(session, apiKey) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveSessionKey(apiKey), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(session), 'utf8'),
    cipher.final()
  ]);
  return [
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url')
  ].join('.');
}

function readSessionToken(token, apiKey, expectedKind, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 160000) {
    throw sessionError('A sessão de estudo é inválida ou demasiado grande.');
  }

  const [encodedIv, encodedTag, encodedData, ...extra] = token.split('.');
  if (!encodedIv || !encodedTag || !encodedData || extra.length) {
    throw sessionError('A sessão de estudo é inválida.');
  }

  let session;
  try {
    const iv = Buffer.from(encodedIv, 'base64url');
    const tag = Buffer.from(encodedTag, 'base64url');
    const encrypted = Buffer.from(encodedData, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || !encrypted.length) {
      throw new Error('Invalid encrypted session.');
    }
    const decipher = createDecipheriv('aes-256-gcm', deriveSessionKey(apiKey), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    session = JSON.parse(decrypted.toString('utf8'));
  } catch {
    throw sessionError('A sessão de estudo é inválida ou expirou.');
  }

  if (
    !session ||
    session.version !== 1 ||
    session.kind !== expectedKind ||
    typeof session.id !== 'string' ||
    !Array.isArray(session.questions) ||
    session.questions.length === 0 ||
    !Number.isFinite(session.issuedAt) ||
    !Number.isFinite(session.expiresAt)
  ) {
    throw sessionError('A sessão não corresponde a este tipo de atividade.');
  }
  if (session.issuedAt > now + 30000) {
    throw sessionError('A hora de início da sessão é inválida.');
  }
  if (session.expiresAt <= now) {
    throw sessionError('A sessão expirou. Gera uma nova atividade.', 410);
  }
  return session;
}

async function getOrCreateAssessmentResult(sessionId, expiresAt, createResult) {
  const now = Date.now();
  for (const [key, record] of processedAssessments) {
    if (record.expiresAt <= now) processedAssessments.delete(key);
  }

  const existing = processedAssessments.get(sessionId);
  if (existing) return existing.promise;

  while (processedAssessments.size >= SESSION_CACHE_LIMIT) {
    processedAssessments.delete(processedAssessments.keys().next().value);
  }

  const record = { expiresAt, promise: null };
  record.promise = Promise.resolve().then(createResult);
  processedAssessments.set(sessionId, record);
  try {
    return await record.promise;
  } catch (error) {
    processedAssessments.delete(sessionId);
    throw error;
  }
}

module.exports = {
  createSessionToken,
  getOrCreateAssessmentResult,
  randomUUID,
  readSessionToken
};
