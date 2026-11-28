const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

function createError(message, statusCode) {
  return Object.assign(new Error(message), { statusCode });
}

async function requestStructuredOutput({ apiKey, model, messages, schema, temperature = 0.3 }) {
  let response;
  try {
    response = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        temperature,
        response_format: {
          type: 'json_schema',
          json_schema: schema
        },
        messages
      })
    });
  } catch {
    throw createError('Não foi possível contactar a inteligência artificial. Tente novamente.', 502);
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw createError('O limite de pedidos da Groq foi atingido. Tente novamente mais tarde.', 429);
    }
    if (response.status === 401) {
      throw createError('A autenticação com a Groq falhou.', 500);
    }
    throw createError('A Groq não conseguiu processar o pedido. Tente novamente.', 502);
  }

  let responseData;
  try {
    responseData = await response.json();
  } catch {
    throw createError('A inteligência artificial devolveu uma resposta inválida.', 502);
  }

  const content = responseData?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw createError('A inteligência artificial não devolveu dados válidos.', 502);
  }

  try {
    return JSON.parse(content);
  } catch {
    throw createError('A inteligência artificial devolveu dados inválidos.', 502);
  }
}

module.exports = { requestStructuredOutput };
