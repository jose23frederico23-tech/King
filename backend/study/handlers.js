const {
  MAX_ANSWERS_BODY_BYTES,
  generateStudySession,
  gradeSessionRequest,
  validateGenerationInput,
  validateGradeInput
} = require('./exercises');
const { allowStudyRequest } = require('./rate-limit');
const { readSessionToken } = require('./session');
const {
  consumeAiMessage,
  findAssessmentAttempt,
  saveAssessmentAttempt,
  sendHttpError,
  verifyAccessToken
} = require('../supabase');

const MAX_REQUEST_BYTES = MAX_ANSWERS_BODY_BYTES;

function bodySize(data) {
  try {
    return Buffer.byteLength(JSON.stringify(data || {}), 'utf8');
  } catch {
    return Infinity;
  }
}

async function handleStudyRequest(req, res, { action, kind }) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  let data = req.body;
  if (Buffer.isBuffer(data)) data = data.toString('utf8');
  if (typeof data === 'string') {
    if (Buffer.byteLength(data, 'utf8') > MAX_REQUEST_BYTES) {
      return res.status(413).json({ error: 'O pedido é demasiado grande.' });
    }
    try {
      data = JSON.parse(data);
    } catch {
      return res.status(400).json({ error: 'O corpo do pedido deve ser JSON válido.' });
    }
  }
  if (bodySize(data) > MAX_REQUEST_BYTES) {
    return res.status(413).json({ error: 'O pedido é demasiado grande.' });
  }
  if (!allowStudyRequest(req)) {
    return res.status(429).json({ error: 'Atingiste o limite temporário de pedidos. Tenta novamente mais tarde.' });
  }

  let user;
  try {
    user = await verifyAccessToken(req);
  } catch (error) {
    return sendHttpError(res, error);
  }

  const apiKey = (process.env.LordIA || process.env.GROQ_API_KEY || process.env.GROQ_API || '').trim();
  const model = (process.env.GROQ_MODEL || 'openai/gpt-oss-20b').trim();
  if (!apiKey) {
    console.error('LordIA/GROQ_API_KEY não está configurada.');
    return res.status(500).json({ error: 'O serviço de estudo não está configurado corretamente.' });
  }
  if (!model) {
    return res.status(500).json({ error: 'O modelo de inteligência artificial não está configurado.' });
  }

  try {
    if (action === 'generate') {
      const inputError = validateGenerationInput(data, kind);
      if (inputError) return res.status(400).json({ error: inputError });
      await consumeAiMessage(user, `${kind}_generation`);
      const result = await generateStudySession(data, kind, apiKey, model);
      return res.status(200).json({ success: true, data: result });
    }

    if (action === 'grade') {
      const inputError = validateGradeInput(data, kind);
      if (inputError) return res.status(400).json({ error: inputError });
      const session = readSessionToken(data.sessionToken, apiKey, kind);
      if (kind === 'assessment') {
        const existing = await findAssessmentAttempt(user, session.id);
        if (existing?.corrections && typeof existing.corrections === 'object') {
          return res.status(200).json({ success: true, data: existing.corrections });
        }
      }
      await consumeAiMessage(user, `${kind}_grading`);
      const result = await gradeSessionRequest(session, data, apiKey, model);
      if (kind === 'assessment') {
        await saveAssessmentAttempt(user, {
          id: session.id,
          title: session.title,
          startedAt: new Date(session.issuedAt).toISOString(),
          questions: session.questions.map(({ id, type, question, topicTag, options, points }) => ({
            id, type, question, topicTag, options, points
          })),
          answers: data.answers,
          result
        });
      }
      return res.status(200).json({ success: true, data: result });
    }

    return res.status(404).json({ error: 'Ação de estudo desconhecida.' });
  } catch (error) {
    console.error(`Falha na rota de ${kind === 'assessment' ? 'avaliações' : 'exercícios'} (${action}):`, error?.message || error);
    return res.status(error.statusCode || 502).json({
      error: error.message || 'Não foi possível concluir o pedido. Tenta novamente.'
    });
  }
}

module.exports = { handleStudyRequest };
