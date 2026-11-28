const {
  createConversation,
  findOwnedConversation,
  sendHttpError,
  supabaseRest,
  verifyAccessToken
} = require('../backend/supabase');

function readBody(req) {
  let data = req.body;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
}

function validId(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const user = await verifyAccessToken(req);

    if (req.method === 'GET') {
      const query = new URLSearchParams({
        select: 'id,title,created_at,updated_at',
        user_id: `eq.${user.id}`,
        order: 'updated_at.desc',
        limit: '100'
      });
      const { response, data } = await supabaseRest(user, `conversations?${query}`);
      if (!response.ok || !Array.isArray(data)) {
        console.error('A listagem de conversas falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível carregar as conversas.' });
      }
      return res.status(200).json({ conversations: data });
    }

    if (req.method === 'POST') {
      const body = readBody(req);
      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      if (!title || title.length > 120) {
        return res.status(400).json({ error: 'O título deve ter entre 1 e 120 caracteres.' });
      }
      const conversation = await createConversation(user, title);
      return res.status(201).json({ conversation });
    }

    if (req.method === 'PATCH') {
      const body = readBody(req);
      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      if (!validId(body?.id) || !title || title.length > 120) {
        return res.status(400).json({ error: 'A conversa ou o título são inválidos.' });
      }
      const query = new URLSearchParams({
        id: `eq.${body.id}`,
        user_id: `eq.${user.id}`,
        select: 'id,title,created_at,updated_at'
      });
      const { response, data } = await supabaseRest(user, `conversations?${query}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({ title, updated_at: new Date().toISOString() })
      });
      if (!response.ok) {
        console.error('A alteração do título falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível alterar o título.' });
      }
      if (!Array.isArray(data) || !data[0]) {
        return res.status(404).json({ error: 'A conversa não existe ou não te pertence.' });
      }
      return res.status(200).json({ conversation: data[0] });
    }

    if (req.method === 'DELETE') {
      const body = readBody(req);
      if (!validId(body?.id)) {
        return res.status(400).json({ error: 'A conversa indicada é inválida.' });
      }
      const ownedConversation = await findOwnedConversation(user, body.id);
      if (!ownedConversation) {
        return res.status(404).json({ error: 'A conversa não existe ou não te pertence.' });
      }
      const messageQuery = new URLSearchParams({
        conversation_id: `eq.${body.id}`,
        select: 'id'
      });
      const deletedMessages = await supabaseRest(user, `messages?${messageQuery}`, {
        method: 'DELETE'
      });
      if (!deletedMessages.response.ok) {
        console.error('A eliminação das mensagens falhou com HTTP', deletedMessages.response.status);
        return res.status(502).json({ error: 'Não foi possível eliminar as mensagens da conversa.' });
      }
      const query = new URLSearchParams({
        id: `eq.${body.id}`,
        user_id: `eq.${user.id}`,
        select: 'id'
      });
      const { response, data } = await supabaseRest(user, `conversations?${query}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' }
      });
      if (!response.ok) {
        console.error('A eliminação da conversa falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível eliminar a conversa.' });
      }
      if (!Array.isArray(data) || !data.length) {
        return res.status(404).json({ error: 'A conversa não existe ou não te pertence.' });
      }
      return res.status(200).json({ success: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (error) {
    return sendHttpError(res, error);
  }
};
