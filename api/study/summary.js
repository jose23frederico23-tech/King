const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const {
  consumeAiMessage,
  saveStudyMaterial,
  sendHttpError,
  verifyAccessToken
} = require('../../backend/supabase');
const MAX_REQUEST_BYTES = 64 * 1024;

const SUMMARY_SCHEMA = {
  name: 'study_summary',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      introduction: { type: 'string' },
      definition: { type: 'string' },
      keyConcepts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            explanation: { type: 'string' }
          },
          required: ['title', 'explanation'],
          additionalProperties: false
        }
      },
      development: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            heading: { type: 'string' },
            content: { type: 'string' }
          },
          required: ['heading', 'content'],
          additionalProperties: false
        }
      },
      examples: { type: 'array', items: { type: 'string' } },
      conclusion: { type: 'string' },
      keywords: { type: 'array', items: { type: 'string' } }
    },
    required: ['title', 'introduction', 'definition', 'keyConcepts', 'development', 'examples', 'conclusion', 'keywords'],
    additionalProperties: false
  }
};

function validateInput(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return 'O pedido JSON é inválido.';
  }
  if (typeof data.topic !== 'string' || !data.topic.trim()) {
    return 'Indica um tema para gerar o resumo.';
  }
  if (data.topic.trim().length > 200) {
    return 'O tema deve ter até 200 caracteres.';
  }
  if (typeof data.sourceText !== 'string' && data.sourceText !== undefined) {
    return 'O texto de referência é inválido.';
  }
  if (typeof data.sourceText === 'string' && data.sourceText.length > 12000) {
    return 'O texto de referência deve ter até 12000 caracteres.';
  }
  if (!['short', 'medium', 'complete'].includes(data.depth)) {
    return 'O nível de profundidade é inválido.';
  }
  if (!['simple', 'intermediate', 'advanced'].includes(data.languageLevel)) {
    return 'O nível de linguagem é inválido.';
  }
  if (data.academicLevel !== undefined && (typeof data.academicLevel !== 'string' || data.academicLevel.length > 120)) {
    return 'O nível académico é inválido.';
  }
  return null;
}

function validateSummary(data) {
  return data && typeof data.title === 'string'
    && typeof data.introduction === 'string'
    && typeof data.definition === 'string'
    && Array.isArray(data.keyConcepts)
    && Array.isArray(data.development)
    && Array.isArray(data.examples)
    && typeof data.conclusion === 'string'
    && Array.isArray(data.keywords);
}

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
    try { data = JSON.parse(data); } catch {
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
    return res.status(500).json({ error: 'O serviço de resumos não está configurado corretamente.' });
  }
  try {
    await consumeAiMessage(user, 'summary');
  } catch (error) {
    return sendHttpError(res, error);
  }

  const depthNames = { short: 'curto', medium: 'médio', complete: 'completo' };
  const languageNames = { simple: 'simples', intermediate: 'intermédio', advanced: 'avançado' };
  const systemPrompt =
    'És um professor especialista em produção de materiais educativos. ' +
    'Escreve em português natural e compreensível para estudantes de Angola, Portugal e Brasil. ' +
    'Adapta a explicação ao nível académico indicado. Explica termos técnicos. ' +
    'Não inventes factos e não omitas conceitos essenciais. Evita repetições e textos desnecessários. ' +
    'Quando houver texto de referência, dá prioridade absoluta às informações desse material e distingue-as de conhecimento complementar. ' +
    'Se o tema estiver demasiado vago, indica a limitação de forma breve e pede esclarecimento. ' +
    'Devolve exclusivamente o objeto JSON solicitado, sem Markdown, comentários ou texto fora do JSON.';

  const userPrompt = [
    `Tema: ${data.topic.trim()}`,
    `Profundidade: ${depthNames[data.depth]}`,
    `Linguagem: ${languageNames[data.languageLevel]}`,
    `Nível académico: ${data.academicLevel?.trim() || 'não indicado'}`,
    data.sourceText?.trim() ? `Texto de referência:\n${data.sourceText.trim()}` : 'Não foi fornecido texto de referência.'
  ].join('\n');

  try {
    const result = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        response_format: {
          type: 'json_schema',
          json_schema: SUMMARY_SCHEMA
        },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });

    if (!result.ok) {
      console.error('A Groq respondeu com erro HTTP:', result.status);
      if (result.status === 429) return res.status(429).json({ error: 'O limite de pedidos da Groq foi atingido. Tente novamente mais tarde.' });
      if (result.status === 401) return res.status(500).json({ error: 'A autenticação com a Groq falhou.' });
      return res.status(502).json({ error: 'A Groq não conseguiu gerar o resumo. Tente novamente.' });
    }

    const responseData = await result.json();
    const content = responseData?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return res.status(502).json({ error: 'A inteligência artificial não devolveu um resumo válido.' });
    }

    let summary;
    try { summary = JSON.parse(content); } catch {
      return res.status(502).json({ error: 'A inteligência artificial não devolveu dados válidos.' });
    }
    if (!validateSummary(summary)) {
      return res.status(502).json({ error: 'A resposta do resumo estava incompleta.' });
    }
    try {
      await saveStudyMaterial(user, {
        title: summary.title,
        materialType: 'summary',
        subject: data.topic.trim(),
        content: JSON.stringify(summary)
      });
    } catch (error) {
      return sendHttpError(res, error);
    }
    return res.status(200).json({ success: true, data: summary });
  } catch (error) {
    console.error('Falha ao gerar resumo:', error?.message || error);
    return res.status(502).json({ error: 'Não foi possível contactar a inteligência artificial. Tente novamente.' });
  }
};
