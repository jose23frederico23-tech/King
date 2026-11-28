const {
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

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  try {
    const user = await verifyAccessToken(req);
    const filter = `profiles?id=eq.${encodeURIComponent(user.id)}&select=id,full_name,email,created_at`;

    if (req.method === 'GET') {
      const { response, data } = await supabaseRest(user, filter);
      if (!response.ok) {
        console.error('A consulta do perfil falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível carregar o perfil.' });
      }
      if (!Array.isArray(data) || !data[0]) {
        return res.status(404).json({ error: 'O perfil ainda não está disponível.' });
      }
      let profile = data[0];
      if (user.email && profile.email !== user.email) {
        const { response: syncResponse, data: syncedProfile } = await supabaseRest(user, filter, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'return=representation'
          },
          body: JSON.stringify({ email: user.email })
        });
        if (!syncResponse.ok || !Array.isArray(syncedProfile) || !syncedProfile[0]) {
          console.error('A sincronização do email do perfil falhou com HTTP', syncResponse.status);
          return res.status(502).json({ error: 'Não foi possível sincronizar o email confirmado com o perfil.' });
        }
        profile = syncedProfile[0];
      }
      return res.status(200).json({ profile });
    }

    if (req.method === 'PATCH') {
      const body = readBody(req);
      const fullName = typeof body?.full_name === 'string' ? body.full_name.trim() : '';
      if (fullName.length < 2 || fullName.length > 120) {
        return res.status(400).json({ error: 'O nome deve ter entre 2 e 120 caracteres.' });
      }
      const { response, data } = await supabaseRest(user, filter, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({ full_name: fullName })
      });
      if (!response.ok) {
        console.error('A atualização do perfil falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível atualizar o perfil.' });
      }
      if (!Array.isArray(data) || !data[0]) {
        return res.status(404).json({ error: 'O perfil não foi encontrado.' });
      }
      return res.status(200).json({ profile: data[0] });
    }

    if (req.method === 'POST') {
      const fullName = typeof user.user.user_metadata?.full_name === 'string'
        ? user.user.user_metadata.full_name.trim()
        : '';
      if (!fullName) {
        return res.status(400).json({ error: 'O nome da conta não está disponível.' });
      }
      const { response, data } = await supabaseRest(user, 'profiles?on_conflict=id', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=representation'
        },
        body: JSON.stringify({
          id: user.id,
          full_name: fullName,
          email: user.email
        })
      });
      if (!response.ok || !Array.isArray(data) || !data[0]) {
        console.error('A criação do perfil falhou com HTTP', response.status);
        return res.status(502).json({ error: 'Não foi possível criar o perfil.' });
      }
      return res.status(201).json({ profile: data[0] });
    }

    res.setHeader('Allow', 'GET, POST, PATCH');
    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (error) {
    return sendHttpError(res, error);
  }
};
