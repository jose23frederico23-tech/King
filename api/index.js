const querystring = require('node:querystring');

const BODY_PARSER_LIMIT = 1024 * 1024;
const UPLOAD_PATH = '/api/study/upload';
const routes = new Map([
  ['/api/assessments', require('../backend/routes/assessments')],
  ['/api/auth/config', require('../backend/routes/auth/config')],
  ['/api/chat', require('../backend/routes/chat')],
  ['/api/conversations', require('../backend/routes/conversations')],
  ['/api/materials', require('../backend/routes/materials')],
  ['/api/messages', require('../backend/routes/messages')],
  ['/api/profile', require('../backend/routes/profile')],
  ['/api/study/assessment/generate', require('../backend/routes/study/assessment/generate')],
  ['/api/study/assessment/grade', require('../backend/routes/study/assessment/grade')],
  ['/api/study/exercises/generate', require('../backend/routes/study/exercises/generate')],
  ['/api/study/exercises/grade', require('../backend/routes/study/exercises/grade')],
  ['/api/study/mindmap', require('../backend/routes/study/mindmap')],
  ['/api/study/summary', require('../backend/routes/study/summary')],
  [UPLOAD_PATH, require('../backend/routes/study/upload')]
]);

function getPathname(value) {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value, 'http://vercel.local').pathname;
  } catch {
    return null;
  }
}

function getRequestPath(req) {
  const candidates = [
    req.url,
    req.headers?.['x-matched-path'],
    req.headers?.['x-original-url'],
    req.headers?.['x-rewrite-url']
  ];
  for (const candidate of candidates) {
    const pathname = getPathname(candidate);
    if (routes.has(pathname)) return pathname;
  }
  return getPathname(req.url);
}

function getBodySize(body) {
  if (Buffer.isBuffer(body)) return body.length;
  if (typeof body === 'string') return Buffer.byteLength(body, 'utf8');
  try {
    return Buffer.byteLength(JSON.stringify(body), 'utf8');
  } catch {
    return Infinity;
  }
}

function parseBody(buffer, req) {
  const contentType = String(req.headers?.['content-type'] || '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  const text = buffer.toString('utf8');

  if (contentType === 'application/json' || contentType.endsWith('+json')) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  if (contentType === 'application/x-www-form-urlencoded') {
    return querystring.parse(text);
  }
  return text;
}

function rejectOversizedBody(req, res) {
  req.resume?.();
  res.status(413).json({ error: 'O pedido é demasiado grande.' });
  return false;
}

async function prepareRequest(req, res, pathname) {
  if (pathname === UPLOAD_PATH) return true;

  if (req.body !== undefined && req.body !== null) {
    if (getBodySize(req.body) > BODY_PARSER_LIMIT) {
      return rejectOversizedBody(req, res);
    }
    if (Buffer.isBuffer(req.body)) req.body = parseBody(req.body, req);
    return true;
  }

  const contentLength = Number(req.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > BODY_PARSER_LIMIT) {
    return rejectOversizedBody(req, res);
  }
  if (typeof req[Symbol.asyncIterator] !== 'function') return true;

  const chunks = [];
  let totalBytes = 0;
  let oversized = false;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > BODY_PARSER_LIMIT) {
      oversized = true;
      chunks.length = 0;
      continue;
    }
    if (!oversized) chunks.push(buffer);
  }
  if (oversized) {
    res.status(413).json({ error: 'O pedido é demasiado grande.' });
    return false;
  }
  if (totalBytes > 0) req.body = parseBody(Buffer.concat(chunks, totalBytes), req);
  return true;
}

function populateQuery(req) {
  if (req.query !== undefined && req.query !== null) return;
  try {
    const url = new URL(req.url || '/', 'http://vercel.local');
    req.query = querystring.parse(url.search.slice(1));
  } catch {
    req.query = {};
  }
}

async function handler(req, res) {
  const pathname = getRequestPath(req);
  const route = routes.get(pathname);
  if (!route) return res.status(404).json({ error: 'Rota da API não encontrada.' });

  populateQuery(req);
  if (!await prepareRequest(req, res, pathname)) return;
  return route(req, res);
}

module.exports = handler;
module.exports.config = {
  api: { bodyParser: false }
};
