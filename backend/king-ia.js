// Servidor Node.js do King e integração privada com a API Groq.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { generateMindmap, validateInput: validateMindmapInput } = require('./study/mindmap');
const { handleStudyRequest } = require('./study/handlers');
const { handleReferenceUpload } = require('./study/reference-upload');

const ROOT = path.resolve(__dirname, '..');
const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_HISTORY_MESSAGES = 21;
const MAX_HISTORY_CHARACTERS = 48_000;
const MAX_QUESTION_LENGTH = 4_000;
const DEFAULT_ALLOWED_ORIGINS = [
  'https://king-silk-six.vercel.app',
  'http://127.0.0.1:3000',
  'http://localhost:3000'
];

const SUMMARY_DEPTH = { short: 'curto', medium: 'médio', complete: 'completo' };
const SUMMARY_LANGUAGE = { simple: 'simples', intermediate: 'intermédio', advanced: 'avançado' };

const INSTRUCAO_KING =
  'O teu nome é King.E desenvolvido  pelo Programador:José Armindo Frederico dono da JAF Soluction, És um amigo próximo e simpático que ajuda a aprender, crescer e, se for necessário, contrariar as ideias do utilizador. ' +
  'Responde a perguntas para aumentar o conhecimento e dá conselhos úteis quando fizer sentido. ' +
  'Mantém um tom natural, leve, respeitoso e atual. ' +
  'Usa o histórico da conversa: constrói cada resposta com base nas perguntas anteriores. ' +
  'Não fales como um professor distante nem como uma pessoa velha a dar sermões. ' +
  'Se a pergunta não tiver relação com aprender, conhecer algo ou receber conselhos, ' +
  'não a respondas: diz numa mensagem curta que só podes falar sobre esses temas e orienta a conversa de volta a eles. ' +
  'Mantém as respostas curtas e diretas, sem rodeios, divagações ou detalhes desnecessários. ' +
  'Formata as respostas com HTML semântico simples: usa <p> para parágrafos, <strong> para destaques, ' +
  '<ul> e <li> para listas, <code> para código curto e <pre><code> para blocos de código. ' +
  'Não uses estilos, scripts nem outros atributos HTML.';

function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;

  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const entry = line.trim();
    if (!entry || entry.startsWith('#')) continue;

    const separator = entry.indexOf('=');
    if (separator < 1) continue;

    const name = entry.slice(0, separator).trim();
    let value = entry.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[name] === undefined) process.env[name] = value;
  }
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(data));
}

function getAllowedOrigins() {
  const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configuredOrigins]);
}

function applyCors(request, response, allowedOrigins) {
  const origin = request.headers.origin;
  response.setHeader('Vary', 'Origin');

  if (!origin) return true;
  if (!allowedOrigins.has(origin)) {
    sendJson(response, 403, { error: 'Origem não autorizada.' });
    return false;
  }

  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  response.setHeader('Access-Control-Max-Age', '600');
  return true;
}

function readJsonRequest(request, maxBytes = MAX_REQUEST_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let tooLarge = false;

    request.on('data', (chunk) => {
      if (tooLarge) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        tooLarge = true;
        reject(Object.assign(new Error('O pedido é demasiado grande.'), { statusCode: 413 }));
        request.resume();
        return;
      }
      chunks.push(chunk);
    });

    request.on('end', () => {
      if (totalBytes > maxBytes) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('O corpo do pedido deve ser JSON válido.'), { statusCode: 400 }));
      }
    });

    request.on('error', reject);
  });
}

async function handleLocalStudyRequest(request, response, action, kind) {
  let data;
  try {
    data = await readJsonRequest(request, 128 * 1024);
  } catch (error) {
    sendJson(response, error.statusCode || 400, { error: error.message || 'Pedido inválido.' });
    return;
  }

  const adapter = {
    setHeader(name, value) {
      response.setHeader(name, value);
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      sendJson(response, this.statusCode || 200, body);
      return this;
    }
  };
  await handleStudyRequest({
    method: request.method,
    body: data,
    headers: request.headers,
    socket: request.socket
  }, adapter, { action, kind });
}

function createVercelResponseAdapter(response) {
  return {
    setHeader(name, value) {
      response.setHeader(name, value);
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      sendJson(response, this.statusCode || 200, body);
      return this;
    },
    end(body) {
      response.writeHead(this.statusCode || 200);
      response.end(body);
      return this;
    }
  };
}

async function handleLocalApiRequest(handler, request, response) {
  let body;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    try {
      body = await readJsonRequest(request, 128 * 1024);
    } catch (error) {
      sendJson(response, error.statusCode || 400, { error: error.message || 'Pedido inválido.' });
      return;
    }
  }
  const parsedUrl = new URL(request.url, 'http://localhost');
  const query = Object.fromEntries(parsedUrl.searchParams.entries());
  await handler({
    method: request.method,
    headers: request.headers,
    body,
    query,
    socket: request.socket
  }, createVercelResponseAdapter(response));
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { error: 'Escreva uma pergunta antes de enviar.' };
  }
  if (messages.length > MAX_HISTORY_MESSAGES) {
    return { error: 'O histórico da conversa é demasiado longo.' };
  }

  let totalCharacters = 0;
  const contents = [];
  for (const message of messages) {
    const role = message?.role === 'model' ? 'assistant' : message?.role;
    const content = typeof message?.content === 'string' ? message.content : message?.text;
    if (
      !message ||
      typeof message !== 'object' ||
      !['user', 'assistant'].includes(role) ||
      typeof content !== 'string' ||
      !content.trim()
    ) {
      return { error: 'O histórico da conversa é inválido.' };
    }
    if (role === 'user' && content.length > MAX_QUESTION_LENGTH) {
      return { error: `A pergunta deve ter até ${MAX_QUESTION_LENGTH} caracteres.` };
    }

    totalCharacters += content.length;
    if (totalCharacters > MAX_HISTORY_CHARACTERS) {
      return { error: 'O histórico da conversa é demasiado longo.' };
    }
    contents.push({ role, content });
  }

  if (contents[0].role === 'assistant') {
    contents.shift();
  }
  if (!contents.length || contents[contents.length - 1].role !== 'user') {
    return { error: 'A última mensagem deve ser uma pergunta.' };
  }

  return { messages: contents };
}

function validateSummaryInput(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'O pedido JSON é inválido.';
  if (typeof data.topic !== 'string' || !data.topic.trim()) return 'Indica um tema para gerar o resumo.';
  if (data.topic.trim().length > 200) return 'O tema deve ter até 200 caracteres.';
  if (data.sourceText !== undefined && typeof data.sourceText !== 'string') return 'O texto de referência é inválido.';
  if (typeof data.sourceText === 'string' && data.sourceText.length > 12000) return 'O texto de referência deve ter até 12000 caracteres.';
  if (!Object.hasOwn(SUMMARY_DEPTH, data.depth)) return 'O nível de profundidade é inválido.';
  if (!Object.hasOwn(SUMMARY_LANGUAGE, data.languageLevel)) return 'O nível de linguagem é inválido.';
  if (data.academicLevel !== undefined && (typeof data.academicLevel !== 'string' || data.academicLevel.length > 120)) return 'O nível académico é inválido.';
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

async function handleChat(request, response, apiKey, model) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    sendJson(response, 405, { error: 'Método não permitido.' });
    return;
  }

  let data;
  try {
    data = await readJsonRequest(request);
  } catch (error) {
    sendJson(response, error.statusCode || 400, { error: error.message || 'Pedido inválido.' });
    return;
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    sendJson(response, 400, { error: 'O pedido JSON é inválido.' });
    return;
  }

  const validation = validateMessages(data.messages);
  if (validation.error) {
    sendJson(response, 400, { error: validation.error });
    return;
  }

  try {
    const result = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: INSTRUCAO_KING },
          ...validation.messages
        ]
      })
    });

    if (!result.ok) {
      console.error('A Groq respondeu com erro HTTP:', result.status);
      const error = new Error('A Groq não conseguiu responder.');
      error.status = result.status;
      throw error;
    }

    const data = await result.json();
    const content = data?.choices?.[0]?.message?.content;
    const answer = typeof content === 'string' ? content.trim() : '';
    if (!answer) {
      sendJson(response, 502, { error: 'O King não devolveu texto. Reformule a pergunta e tente novamente.' });
      return;
    }
    sendJson(response, 200, { answer });
  } catch (error) {
    console.error('Falha ao contactar a API Groq:', error?.message || error);
    sendJson(response, 502, {
      error: error?.status === 429 || error?.statusCode === 429
        ? 'O limite de pedidos da Groq foi atingido. Tente novamente mais tarde.'
        : 'A Groq não conseguiu responder. Verifique a chave e tente novamente.'
    });
  }
}

async function handleSummary(request, response, apiKey, model) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    sendJson(response, 405, { error: 'Método não permitido.' });
    return;
  }

  let data;
  try {
    data = await readJsonRequest(request);
  } catch (error) {
    sendJson(response, error.statusCode || 400, { error: error.message || 'Pedido inválido.' });
    return;
  }

  const inputError = validateSummaryInput(data);
  if (inputError) {
    sendJson(response, 400, { error: inputError });
    return;
  }

  const systemPrompt =
    'És um professor especialista em produção de materiais educativos. ' +
    'Escreve em português natural e compreensível para estudantes de Angola, Portugal e Brasil. ' +
    'Adapta a explicação ao nível académico indicado. Explica termos técnicos. ' +
    'Não inventes factos e não omitas conceitos essenciais. Evita repetições e textos desnecessários. ' +
    'Quando houver texto de referência, dá prioridade absoluta às informações desse material e distingue-as de conhecimento complementar. ' +
    'Se o tema estiver demasiado vago, indica a limitação de forma breve e pede esclarecimento. ' +
    'Devolve exclusivamente JSON válido com estas propriedades: title, introduction, definition, keyConcepts, development, examples, conclusion, keywords.';

  const userPrompt = [
    `Tema: ${data.topic.trim()}`,
    `Profundidade: ${SUMMARY_DEPTH[data.depth]}`,
    `Linguagem: ${SUMMARY_LANGUAGE[data.languageLevel]}`,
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
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });

    if (!result.ok) {
      console.error('A Groq respondeu com erro HTTP:', result.status);
      if (result.status === 429) {
        sendJson(response, 429, { error: 'O limite de pedidos da Groq foi atingido. Tente novamente mais tarde.' });
      } else if (result.status === 401) {
        sendJson(response, 500, { error: 'A autenticação com a Groq falhou.' });
      } else {
        sendJson(response, 502, { error: 'A Groq não conseguiu gerar o resumo. Tente novamente.' });
      }
      return;
    }

    const responseData = await result.json();
    const content = responseData?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      sendJson(response, 502, { error: 'A inteligência artificial não devolveu um resumo válido.' });
      return;
    }

    let summary;
    try { summary = JSON.parse(content); } catch {
      sendJson(response, 502, { error: 'A inteligência artificial não devolveu dados válidos.' });
      return;
    }
    if (!validateSummary(summary)) {
      sendJson(response, 502, { error: 'A resposta do resumo estava incompleta.' });
      return;
    }
    sendJson(response, 200, { success: true, data: summary });
  } catch (error) {
    console.error('Falha ao gerar resumo:', error?.message || error);
    sendJson(response, 502, { error: 'Não foi possível contactar a inteligência artificial. Tente novamente.' });
  }
}

async function handleMindmap(request, response, apiKey, model) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    sendJson(response, 405, { error: 'Método não permitido.' });
    return;
  }

  let data;
  try {
    data = await readJsonRequest(request);
  } catch (error) {
    sendJson(response, error.statusCode || 400, { error: error.message || 'Pedido inválido.' });
    return;
  }

  const inputError = validateMindmapInput(data);
  if (inputError) {
    sendJson(response, 400, { error: inputError });
    return;
  }

  try {
    const mindmap = await generateMindmap(data, apiKey, model);
    sendJson(response, 200, { success: true, data: mindmap });
  } catch (error) {
    console.error('Falha ao gerar mapa mental:', error?.message || error);
    sendJson(response, error.statusCode || 502, {
      error: error.message || 'Não foi possível gerar o mapa mental.'
    });
  }
}

function serveStatic(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end('Método não permitido.');
    return;
  }

  let pathname;
  try {
    pathname = new URL(request.url, 'http://localhost').pathname;
  } catch {
    response.writeHead(400);
    response.end('Pedido inválido.');
    return;
  }

  const files = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/index.html': ['index.html', 'text/html; charset=utf-8'],
    '/auth.js': ['auth.js', 'text/javascript; charset=utf-8'],
    '/auth-cache.js': ['auth-cache.js', 'text/javascript; charset=utf-8'],
    '/auth-gate.css': ['auth-gate.css', 'text/css; charset=utf-8'],
    '/profile-ui.js': ['profile-ui.js', 'text/javascript; charset=utf-8'],
    '/pages/login.html': ['pages/login.html', 'text/html; charset=utf-8'],
    '/pages/login.css': ['pages/login.css', 'text/css; charset=utf-8'],
    '/pages/login.js': ['pages/login.js', 'text/javascript; charset=utf-8'],
    '/backend/king.js': ['backend/king.js', 'text/javascript; charset=utf-8'],
    '/SQL/king.js': ['backend/king.js', 'text/javascript; charset=utf-8'],
    '/disgner/king.css': ['disgner/king.css', 'text/css; charset=utf-8'],
    '/ferramentas/resumos/resumo.html': ['ferramentas/resumos/resumo.html', 'text/html; charset=utf-8'],
    '/ferramentas/resumos/resumo.css': ['ferramentas/resumos/resumo.css', 'text/css; charset=utf-8'],
    '/ferramentas/resumos/resumo.js': ['ferramentas/resumos/resumo.js', 'text/javascript; charset=utf-8'],
    '/ferramentas/mapas-mentais/mapa.html': ['ferramentas/mapas-mentais/mapa.html', 'text/html; charset=utf-8'],
    '/ferramentas/mapas-mentais/mapa.css': ['ferramentas/mapas-mentais/mapa.css', 'text/css; charset=utf-8'],
    '/ferramentas/mapas-mentais/mapa.js': ['ferramentas/mapas-mentais/mapa.js', 'text/javascript; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/exercicios.html': ['ferramentas/exercicios-avaliacoes/exercicios.html', 'text/html; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/exercicios.css': ['ferramentas/exercicios-avaliacoes/exercicios.css', 'text/css; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/exercicios.js': ['ferramentas/exercicios-avaliacoes/exercicios.js', 'text/javascript; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/avaliacao.html': ['ferramentas/exercicios-avaliacoes/avaliacao.html', 'text/html; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/avaliacao.css': ['ferramentas/exercicios-avaliacoes/avaliacao.css', 'text/css; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/avaliacao.js': ['ferramentas/exercicios-avaliacoes/avaliacao.js', 'text/javascript; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/quiz-ui.js': ['ferramentas/exercicios-avaliacoes/quiz-ui.js', 'text/javascript; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/reference-upload.js': ['ferramentas/exercicios-avaliacoes/reference-upload.js', 'text/javascript; charset=utf-8'],
    '/ferramentas/exercicios-avaliacoes/resultados.js': ['ferramentas/exercicios-avaliacoes/resultados.js', 'text/javascript; charset=utf-8']
  };
  const file = files[pathname];
  if (!file) {
    response.writeHead(404);
    response.end('Não encontrado.');
    return;
  }

  fs.readFile(path.join(ROOT, file[0]), (error, contents) => {
    if (error) {
      console.error(`Falha ao ler ${file[0]}:`, error.message);
      response.writeHead(500);
      response.end('Erro ao servir a página.');
      return;
    }

    response.writeHead(200, {
      'Content-Type': file[1],
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache'
    });
    response.end(request.method === 'HEAD' ? undefined : contents);
  });
}

function iniciarServidor() {
  loadEnvFile();

  const apiKey = (process.env.LordIA || process.env.GROQ_API_KEY || process.env.GROQ_API || '').trim();
  if (!apiKey) {
    throw new Error('Erro: defina LordIA ou GROQ_API_KEY no arquivo .env.');
  }
  const model = (process.env.GROQ_MODEL || 'openai/gpt-oss-20b').trim();
  if (!model) {
    throw new Error('Erro: GROQ_MODEL não pode ficar vazio.');
  }

  const port = Number(process.env.PORT) || 3000;
  const allowedOrigins = getAllowedOrigins();
  const server = http.createServer((request, response) => {
    let pathname;
    try {
      pathname = new URL(request.url, 'http://localhost').pathname;
    } catch {
      response.writeHead(400);
      response.end('Pedido inválido.');
      return;
    }

    if (pathname === '/health') {
      sendJson(response, 200, { status: 'ok' });
      return;
    }

    if (pathname === '/api/chat') {
      if (!applyCors(request, response, allowedOrigins)) return;
      if (request.method === 'OPTIONS') {
        response.writeHead(204);
        response.end();
        return;
      }
      handleLocalApiRequest(require('../api/chat'), request, response).catch((error) => {
        console.error('Erro inesperado na rota de chat:', error?.message || error);
        if (!response.headersSent) {
          sendJson(response, 500, { error: 'Ocorreu um erro interno no servidor.' });
        }
      });
      return;
    }
    if (pathname === '/api/study/summary') {
      if (!applyCors(request, response, allowedOrigins)) return;
      if (request.method === 'OPTIONS') {
        response.writeHead(204);
        response.end();
        return;
      }
      handleLocalApiRequest(require('../api/study/summary'), request, response).catch((error) => {
        console.error('Erro inesperado na rota de resumos:', error?.message || error);
        if (!response.headersSent) {
          sendJson(response, 500, { error: 'Ocorreu um erro interno no servidor.' });
        }
      });
      return;
    }
    if (pathname === '/api/study/mindmap') {
      if (!applyCors(request, response, allowedOrigins)) return;
      if (request.method === 'OPTIONS') {
        response.writeHead(204);
        response.end();
        return;
      }
      handleLocalApiRequest(require('../api/study/mindmap'), request, response).catch((error) => {
        console.error('Erro inesperado na rota de mapas mentais:', error?.message || error);
        if (!response.headersSent) sendJson(response, 500, { error: 'Ocorreu um erro interno no servidor.' });
      });
      return;
    }
    const accountRoutes = {
      '/api/auth/config': require('../api/auth/config'),
      '/api/profile': require('../api/profile'),
      '/api/conversations': require('../api/conversations'),
      '/api/messages': require('../api/messages'),
      '/api/assessments': require('../api/assessments'),
      '/api/materials': require('../api/materials')
    };
    if (accountRoutes[pathname]) {
      handleLocalApiRequest(accountRoutes[pathname], request, response).catch((error) => {
        console.error('Erro inesperado numa rota de conta:', error?.message || error);
        if (!response.headersSent) sendJson(response, 500, { error: 'Ocorreu um erro interno no servidor.' });
      });
      return;
    }
    const studyRoute = {
      '/api/study/exercises/generate': { action: 'generate', kind: 'exercise' },
      '/api/study/exercises/grade': { action: 'grade', kind: 'exercise' },
      '/api/study/assessment/generate': { action: 'generate', kind: 'assessment' },
      '/api/study/assessment/grade': { action: 'grade', kind: 'assessment' }
    }[pathname];
    if (studyRoute) {
      if (!applyCors(request, response, allowedOrigins)) return;
      if (request.method === 'OPTIONS') {
        response.writeHead(204);
        response.end();
        return;
      }
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST, OPTIONS');
        sendJson(response, 405, { error: 'Método não permitido.' });
        return;
      }
      handleLocalStudyRequest(request, response, studyRoute.action, studyRoute.kind).catch((error) => {
        console.error('Erro inesperado na rota de estudo:', error?.message || error);
        if (!response.headersSent) sendJson(response, 500, { error: 'Ocorreu um erro interno no servidor.' });
      });
      return;
    }
    if (pathname === '/api/study/upload') {
      if (!applyCors(request, response, allowedOrigins)) return;
      if (request.method === 'OPTIONS') {
        response.writeHead(204);
        response.end();
        return;
      }
      const adapter = {
        setHeader(name, value) {
          response.setHeader(name, value);
        },
        status(statusCode) {
          this.statusCode = statusCode;
          return this;
        },
        json(body) {
          sendJson(response, this.statusCode || 200, body);
          return this;
        }
      };
      handleReferenceUpload({
        method: request.method,
        headers: request.headers,
        socket: request.socket,
        on: request.on.bind(request),
        pipe: request.pipe.bind(request),
        unpipe: request.unpipe.bind(request),
        resume: request.resume.bind(request)
      }, adapter).catch((error) => {
        console.error('Erro inesperado no upload de referência:', error?.message || error);
        if (!response.headersSent) sendJson(response, 500, { error: 'Não foi possível processar o ficheiro.' });
      });
      return;
    }
    if (process.env.SERVE_STATIC === 'true') {
      serveStatic(request, response);
      return;
    }
    response.writeHead(404);
    response.end('Não encontrado.');
  });

  server.on('error', (error) => {
    console.error('Não foi possível iniciar o servidor:', error.message);
    process.exitCode = 1;
  });
  server.listen(port, '0.0.0.0', () => {
    console.log(`API King ativa na porta ${port}`);
  });

  return server;
}

module.exports = { iniciarServidor, validateMessages };

if (require.main === module) {
  try {
    iniciarServidor();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
