const { getSupabaseConfig, sendHttpError } = require('../../backend/supabase');

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const { baseUrl, anonKey } = getSupabaseConfig();
    return res.status(200).json({ supabaseUrl: baseUrl, anonKey });
  } catch (error) {
    return sendHttpError(res, error);
  }
};
