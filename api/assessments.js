const {
  sendHttpError,
  supabaseRest,
  verifyAccessToken
} = require('../backend/supabase');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const user = await verifyAccessToken(req);
    const query = new URLSearchParams({
      select: 'id,title,corrections,score,max_score,started_at,completed_at,status',
      user_id: `eq.${user.id}`,
      status: 'eq.completed',
      order: 'completed_at.desc',
      limit: '100'
    });
    const { response, data } = await supabaseRest(user, `assessment_attempts?${query}`);
    if (!response.ok || !Array.isArray(data)) {
      console.error('A consulta do histórico de avaliações falhou com HTTP', response.status);
      return res.status(502).json({ error: 'Não foi possível carregar o histórico de avaliações.' });
    }
    return res.status(200).json({
      results: data
        .map((attempt) => attempt.corrections)
        .filter((result) => result && typeof result === 'object' && !Array.isArray(result))
    });
  } catch (error) {
    return sendHttpError(res, error);
  }
};
