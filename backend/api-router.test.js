const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const apiHandler = require('../api');

function createResponse() {
  return {
    headers: {},
    statusCode: 0,
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function jsonResponse(status, value) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return JSON.stringify(value); }
  };
}

function restoreEnvironment(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

test('central router maps every existing API endpoint and preserves handler method responses', async () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnonKey = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = 'https://router-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'router-test-anon-key';

  const cases = [
    ['/api/assessments', 401],
    ['/api/auth/config', 200],
    ['/api/chat', 405],
    ['/api/conversations', 401],
    ['/api/materials', 401],
    ['/api/messages', 401],
    ['/api/profile', 401],
    ['/api/study/assessment/generate', 405],
    ['/api/study/assessment/grade', 405],
    ['/api/study/exercises/generate', 405],
    ['/api/study/exercises/grade', 405],
    ['/api/study/mindmap', 405],
    ['/api/study/summary', 405],
    ['/api/study/upload', 405]
  ];

  try {
    for (const [pathname, expectedStatus] of cases) {
      const response = createResponse();
      await apiHandler({
        method: 'GET',
        url: `${pathname}?preserved=yes`,
        headers: {}
      }, response);
      assert.equal(response.statusCode, expectedStatus, pathname);
    }

    const response = createResponse();
    await apiHandler({ method: 'GET', url: '/api/not-a-route', headers: {} }, response);
    assert.equal(response.statusCode, 404);
  } finally {
    restoreEnvironment('SUPABASE_URL', originalUrl);
    restoreEnvironment('SUPABASE_ANON_KEY', originalAnonKey);
  }
});

test('router parses JSON bodies and preserves query parameters for the original handlers', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnonKey = process.env.SUPABASE_ANON_KEY;
  const conversationId = '00000000-0000-4000-8000-000000000001';
  process.env.SUPABASE_URL = 'https://router-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'router-test-anon-key';

  global.fetch = async (url) => {
    if (url.endsWith('/auth/v1/user')) {
      return jsonResponse(200, { id: 'router-user', email: 'router@example.com' });
    }
    const requestUrl = new URL(url);
    if (requestUrl.pathname.endsWith('/conversations')) {
      assert.equal(requestUrl.searchParams.get('id'), `eq.${conversationId}`);
      return jsonResponse(200, [{ id: conversationId, title: 'Router test' }]);
    }
    if (requestUrl.pathname.endsWith('/messages')) {
      assert.equal(requestUrl.searchParams.get('conversation_id'), `eq.${conversationId}`);
      return jsonResponse(200, [{ id: 'message-1', content: 'Preserved' }]);
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const body = Buffer.from(JSON.stringify({
      topic: 'Fotossíntese',
      depth: 'normal',
      complexity: 'simple'
    }));
    const mindmapRequest = Readable.from([body]);
    Object.assign(mindmapRequest, {
      method: 'POST',
      url: '/api/study/mindmap',
      headers: {
        'content-type': 'application/json',
        'content-length': String(body.length),
        'x-forwarded-for': 'router-json-test'
      }
    });
    const mindmapResponse = createResponse();
    await apiHandler(mindmapRequest, mindmapResponse);
    assert.equal(mindmapResponse.statusCode, 401);
    assert.deepEqual(mindmapRequest.body, {
      topic: 'Fotossíntese',
      depth: 'normal',
      complexity: 'simple'
    });

    const messagesResponse = createResponse();
    await apiHandler({
      method: 'GET',
      url: `/api/messages?conversationId=${conversationId}`,
      headers: { authorization: 'Bearer router-test-token' }
    }, messagesResponse);
    assert.equal(messagesResponse.statusCode, 200);
    assert.deepEqual(messagesResponse.body.messages, [{ id: 'message-1', content: 'Preserved' }]);
  } finally {
    global.fetch = originalFetch;
    restoreEnvironment('SUPABASE_URL', originalUrl);
    restoreEnvironment('SUPABASE_ANON_KEY', originalAnonKey);
  }
});

test('router leaves multipart upload streams intact for PDF and file processing', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnonKey = process.env.SUPABASE_ANON_KEY;
  const boundary = 'king-api-router-test-boundary';
  const content = Buffer.from('Upload text stays available to Busboy.', 'utf8');
  const requestBody = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="notes.txt"\r\nContent-Type: text/plain\r\n\r\n`),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ]);
  process.env.SUPABASE_URL = 'https://router-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'router-test-anon-key';

  global.fetch = async (url) => {
    if (url.endsWith('/auth/v1/user')) {
      return jsonResponse(200, { id: 'router-user', email: 'router@example.com' });
    }
    if (url.endsWith('/rest/v1/study_materials')) {
      return jsonResponse(201, [{ id: 'material-1' }]);
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const request = Readable.from([requestBody]);
    Object.assign(request, {
      method: 'POST',
      url: '/api/study/upload',
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
        'content-length': String(requestBody.length),
        authorization: 'Bearer router-test-token',
        'x-forwarded-for': 'router-upload-test'
      },
      socket: { remoteAddress: 'router-upload-test' }
    });
    const response = createResponse();
    await apiHandler(request, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.data.filename, 'notes.txt');
    assert.equal(response.body.data.text, 'Upload text stays available to Busboy.');
    assert.equal(request.body, undefined);
  } finally {
    global.fetch = originalFetch;
    restoreEnvironment('SUPABASE_URL', originalUrl);
    restoreEnvironment('SUPABASE_ANON_KEY', originalAnonKey);
  }
});

test('central function disables built-in parsing so multipart uploads remain readable', () => {
  assert.deepEqual(apiHandler.config, { api: { bodyParser: false } });
});
