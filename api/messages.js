const {
  findOwnedConversation,
  loadConversationMessages,
  saveConversationMessage,
  sendHttpError,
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
      const conversationId = req.query?.conversationId;
      if (!validId(conversationId)) {
        return res.status(400).json({ error: 'A conversa indicada é inválida.' });
      }
      const conversation = await findOwnedConversation(user, conversationId);
      if (!conversation) {
        return res.status(404).json({ error: 'A conversa não existe ou não te pertence.' });
      }
      const messages = await loadConversationMessages(user, conversationId);
      return res.status(200).json({ messages });
    }

    if (req.method === 'POST') {
      const body = readBody(req);
      if (
        !validId(body?.conversationId) ||
        typeof body?.content !== 'string' ||
        !body.content.trim() ||
        body.content.length > 4000
      ) {
        return res.status(400).json({ error: 'A mensagem é inválida.' });
      }
      const conversation = await findOwnedConversation(user, body.conversationId);
      if (!conversation) {
        return res.status(404).json({ error: 'A conversa não existe ou não te pertence.' });
      }
      const message = await saveConversationMessage(
        user,
        body.conversationId,
        'user',
        body.content.trim()
      );
      return res.status(201).json({ message });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (error) {
    return sendHttpError(res, error);
  }
};
