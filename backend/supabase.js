function createHttpError(message, statusCode) {
  return Object.assign(new Error(message), { statusCode });
}

function getSupabaseConfig() {
  const configuredUrl = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!configuredUrl || !anonKey) {
    throw createHttpError('O serviço de autenticação não está configurado.', 503);
  }

  let url;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw createHttpError('A URL do Supabase está inválida.', 500);
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw createHttpError('A URL do Supabase está inválida.', 500);
  }

  const baseUrl = url.toString()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
  return { baseUrl, anonKey };
}

function readBearerToken(req) {
  const authorization = req.headers?.authorization;
  const match = typeof authorization === 'string'
    ? authorization.match(/^Bearer\s+([^\s]+)$/i)
    : null;
  return match?.[1] || null;
}

function getServiceRoleKey() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    throw createHttpError('A chave privada do Supabase não está configurada no servidor.', 503);
  }
  return serviceRoleKey;
}

async function readResponse(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

async function verifyAccessToken(req) {
  const token = readBearerToken(req);
  if (!token) throw createHttpError('Inicia sessão para continuar.', 401);

  const { baseUrl, anonKey } = getSupabaseConfig();
  let response;
  try {
    response = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    console.error('Não foi possível validar a sessão Supabase:', error?.message || error);
    throw createHttpError('Não foi possível validar a sessão. Tenta novamente.', 502);
  }

  if (response.status === 401 || response.status === 403) {
    throw createHttpError('A sessão expirou. Inicia sessão novamente.', 401);
  }
  const user = await readResponse(response);
  if (!response.ok) {
    console.error('A validação da sessão Supabase falhou com HTTP', response.status);
    throw createHttpError('Não foi possível validar a sessão.', 502);
  }
  if (!user || typeof user.id !== 'string' || !user.id) {
    throw createHttpError('A sessão Supabase não identificou uma conta válida.', 401);
  }
  return { id: user.id, email: user.email || '', user, accessToken: token };
}

async function supabaseRest(user, path, options = {}) {
  const { baseUrl, anonKey } = getSupabaseConfig();
  const normalizedPath = String(path).replace(/^\/+/, '');
  const headers = new Headers(options.headers || {});
  headers.set('apikey', anonKey);
  headers.set('Authorization', `Bearer ${user.accessToken}`);

  let response;
  try {
    response = await fetch(`${baseUrl}/rest/v1/${normalizedPath}`, {
      ...options,
      headers,
      signal: options.signal || AbortSignal.timeout(10000)
    });
  } catch (error) {
    console.error('Não foi possível contactar o Supabase:', error?.message || error);
    throw createHttpError('Não foi possível contactar a base de dados.', 502);
  }

  const data = await readResponse(response);
  return { response, data };
}

async function supabaseServiceRest(path, options = {}) {
  const { baseUrl, anonKey } = getSupabaseConfig();
  const serviceRoleKey = getServiceRoleKey();
  const normalizedPath = String(path).replace(/^\/+/, '');
  const headers = new Headers(options.headers || {});
  headers.set('apikey', anonKey);
  headers.set('Authorization', `Bearer ${serviceRoleKey}`);

  let response;
  try {
    response = await fetch(`${baseUrl}/rest/v1/${normalizedPath}`, {
      ...options,
      headers,
      signal: options.signal || AbortSignal.timeout(10000)
    });
  } catch (error) {
    console.error('Não foi possível contactar o Supabase com a credencial do servidor:', error?.message || error);
    throw createHttpError('Não foi possível contactar a base de dados.', 502);
  }

  const data = await readResponse(response);
  return { response, data };
}

function quotaRejected(data) {
  if (data === false) return true;
  return Boolean(
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    (data.allowed === false || data.success === false || data.consumed === false)
  );
}

function quotaAccepted(data) {
  if (data === true || data === null) return true;
  return Boolean(
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    (data.allowed === true || data.success === true || data.consumed === true)
  );
}

async function consumeAiMessage(user, feature) {
  const { response, data } = await supabaseRest(user, 'rpc/consume_ai_message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_feature: feature })
  });

  if (response.status === 401) throw createHttpError('A sessão expirou. Inicia sessão novamente.', 401);
  if (response.status === 429 || quotaRejected(data)) {
    throw createHttpError('Atingiste o limite diário de utilização da IA.', 429);
  }
  if (!response.ok) {
    console.error('A função consume_ai_message falhou com HTTP', response.status);
    throw createHttpError('Não foi possível validar o limite de utilização da IA.', 502);
  }
  if (!quotaAccepted(data)) {
    console.error('A função consume_ai_message devolveu um resultado inesperado.');
    throw createHttpError('Não foi possível validar o limite de utilização da IA.', 502);
  }
}

async function findOwnedConversation(user, conversationId) {
  const query = new URLSearchParams({
    select: 'id,title,created_at,updated_at',
    id: `eq.${conversationId}`,
    user_id: `eq.${user.id}`,
    limit: '1'
  });
  const { response, data } = await supabaseRest(user, `conversations?${query}`);
  if (!response.ok) {
    console.error('A consulta da conversa falhou com HTTP', response.status);
    throw createHttpError('Não foi possível verificar a conversa.', 502);
  }
  return Array.isArray(data) ? data[0] || null : null;
}

async function createConversation(user, title) {
  const { response, data } = await supabaseRest(user, 'conversations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    },
    body: JSON.stringify({ user_id: user.id, title })
  });
  if (!response.ok || !Array.isArray(data) || !data[0]) {
    console.error('A criação da conversa falhou com HTTP', response.status);
    throw createHttpError('Não foi possível criar a conversa.', 502);
  }
  return data[0];
}

async function loadConversationMessages(user, conversationId) {
  const query = new URLSearchParams({
    select: 'id,conversation_id,role,content,metadata,created_at',
    conversation_id: `eq.${conversationId}`,
    order: 'created_at.asc',
    limit: '100'
  });
  const { response, data } = await supabaseRest(user, `messages?${query}`);
  if (!response.ok || !Array.isArray(data)) {
    console.error('A consulta das mensagens falhou com HTTP', response.status);
    throw createHttpError('Não foi possível carregar as mensagens.', 502);
  }
  return data;
}

async function saveConversationMessage(user, conversationId, role, content) {
  const conversation = await findOwnedConversation(user, conversationId);
  if (!conversation) throw createHttpError('A conversa não existe ou não te pertence.', 404);

  const write = role === 'assistant'
    ? (path, options) => supabaseServiceRest(path, options)
    : (path, options) => supabaseRest(user, path, options);
  const { response, data } = await write('messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    },
    body: JSON.stringify({
      conversation_id: conversationId,
      role,
      content
    })
  });
  if (!response.ok || !Array.isArray(data) || !data[0]) {
    console.error('A gravação da mensagem falhou com HTTP', response.status);
    throw createHttpError('Não foi possível guardar a mensagem.', 502);
  }
  return data[0];
}

async function saveStudyMaterial(user, material) {
  const { response, data } = await supabaseRest(user, 'study_materials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    },
    body: JSON.stringify({
      user_id: user.id,
      title: material.title,
      material_type: material.materialType,
      subject: material.subject || '',
      content: material.content
    })
  });
  if (!response.ok || !Array.isArray(data) || !data[0]) {
    console.error('A gravação do material falhou com HTTP', response.status);
    throw createHttpError('Não foi possível guardar o material de estudo.', 502);
  }
  return data[0];
}

async function findAssessmentAttempt(user, attemptId) {
  const query = new URLSearchParams({
    select: 'id,corrections',
    id: `eq.${attemptId}`,
    user_id: `eq.${user.id}`,
    limit: '1'
  });
  const { response, data } = await supabaseRest(user, `assessment_attempts?${query}`);
  if (!response.ok) {
    console.error('A consulta da avaliação guardada falhou com HTTP', response.status);
    throw createHttpError('Não foi possível consultar a avaliação guardada.', 502);
  }
  return Array.isArray(data) ? data[0] || null : null;
}

async function saveAssessmentAttempt(user, attempt) {
  const { response, data } = await supabaseRest(user, 'assessment_attempts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates,return=representation'
    },
    body: JSON.stringify({
      id: attempt.id,
      user_id: user.id,
      material_id: null,
      title: attempt.title,
      questions: attempt.questions,
      answers: attempt.answers,
      corrections: attempt.result,
      score: attempt.result.score,
      max_score: attempt.result.totalPoints,
      status: 'completed',
      started_at: attempt.startedAt,
      completed_at: attempt.result.completedAt
    })
  });
  if (!response.ok) {
    console.error('A gravação da avaliação falhou com HTTP', response.status);
    throw createHttpError('Não foi possível guardar a avaliação.', 502);
  }
  const saved = Array.isArray(data) ? data[0] : null;
  return saved || findAssessmentAttempt(user, attempt.id);
}

function sendHttpError(res, error) {
  const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
  return res.status(statusCode).json({
    error: error?.message || 'Ocorreu um erro inesperado.'
  });
}

module.exports = {
  consumeAiMessage,
  createHttpError,
  createConversation,
  findOwnedConversation,
  findAssessmentAttempt,
  getSupabaseConfig,
  loadConversationMessages,
  readResponse,
  saveConversationMessage,
  saveStudyMaterial,
  saveAssessmentAttempt,
  sendHttpError,
  supabaseRest,
  supabaseServiceRest,
  verifyAccessToken
};
