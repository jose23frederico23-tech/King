const {
  saveStudyMaterial,
  sendHttpError,
  supabaseRest,
  verifyAccessToken
} = require('../backend/supabase');

const MATERIAL_TYPES = new Set(['summary', 'mindmap', 'reference']);
const MAX_CONTENT_LENGTH = 60 * 1024;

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
        select: 'id,title,material_type,subject,content,created_at,updated_at',
        user_id: `eq.${user.id}`,
        order: 'updated_at.desc',
        limit: '100'
      });
      const { response, data } = await supabaseRest(user, `study_materials?${query}`);
      if (!response.ok || !Array.isArray(data)) {
        console.error('A listagem de materiais falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível carregar os materiais.' });
      }
      return res.status(200).json({ materials: data });
    }

    if (req.method === 'POST') {
      const body = readBody(req);
      if (
        typeof body?.title !== 'string' ||
        !body.title.trim() ||
        body.title.trim().length > 160 ||
        !MATERIAL_TYPES.has(body.materialType) ||
        typeof body.subject !== 'string' ||
        body.subject.length > 120 ||
        typeof body.content !== 'string' ||
        !body.content.trim() ||
        body.content.length > MAX_CONTENT_LENGTH
      ) {
        return res.status(400).json({ error: 'Os dados do material são inválidos ou demasiado grandes.' });
      }
      const material = await saveStudyMaterial(user, {
        title: body.title.trim(),
        materialType: body.materialType,
        subject: body.subject.trim(),
        content: body.content
      });
      return res.status(201).json({ material });
    }

    if (req.method === 'DELETE') {
      const body = readBody(req);
      if (!validId(body?.id)) {
        return res.status(400).json({ error: 'O material indicado é inválido.' });
      }
      const query = new URLSearchParams({
        id: `eq.${body.id}`,
        user_id: `eq.${user.id}`,
        select: 'id'
      });
      const { response, data } = await supabaseRest(user, `study_materials?${query}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' }
      });
      if (!response.ok) {
        console.error('A eliminação do material falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível eliminar o material.' });
      }
      if (!Array.isArray(data) || !data.length) {
        return res.status(404).json({ error: 'O material não existe ou não te pertence.' });
      }
      return res.status(200).json({ success: true });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (error) {
    return sendHttpError(res, error);
  }
};
