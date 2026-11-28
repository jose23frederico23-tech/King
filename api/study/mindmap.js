const { generateMindmap, validateInput } = require('../../backend/study/mindmap');
const {
  consumeAiMessage,
  saveStudyMaterial,
  sendHttpError,
  verifyAccessToken
} = require('../../backend/supabase');
const MAX_REQUEST_BYTES = 64 * 1024;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  let data = req.body;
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
  if (Buffer.byteLength(JSON.stringify(data || {}), 'utf8') > MAX_REQUEST_BYTES) {
    return res.status(413).json({ error: 'O pedido é demasiado grande.' });
  }

  const inputError = validateInput(data);
  if (inputError) return res.status(400).json({ error: inputError });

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
    return res.status(500).json({ error: 'O serviço de mapas mentais não está configurado corretamente.' });
  }
  if (!model) {
    return res.status(500).json({ error: 'O modelo de inteligência artificial não está configurado.' });
  }

  try {
    await consumeAiMessage(user, 'mindmap');
  } catch (error) {
    return sendHttpError(res, error);
  }

  try {
    const mindmap = await generateMindmap(data, apiKey, model);
    await saveStudyMaterial(user, {
      title: mindmap.title,
      materialType: 'mindmap',
      subject: data.topic.trim(),
      content: JSON.stringify(mindmap)
    });
    return res.status(200).json({ success: true, data: mindmap });
  } catch (error) {
    console.error('Falha ao gerar mapa mental:', error?.message || error);
    return sendHttpError(res, error);
  }
};
