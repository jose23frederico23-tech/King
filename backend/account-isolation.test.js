const test = require('node:test');
const assert = require('node:assert/strict');
const conversationsHandler = require('./routes/conversations');
const messagesHandler = require('./routes/messages');
const { saveConversationMessage } = require('./supabase');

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

test('conversation listing is filtered by the JWT user for two accounts', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnonKey = process.env.SUPABASE_ANON_KEY;
  const owners = {
    'token-a': { id: 'user-a', email: 'a@example.com' },
    'token-b': { id: 'user-b', email: 'b@example.com' }
  };
  const seenOwners = [];
  global.fetch = async (url, options = {}) => {
    if (url.endsWith('/auth/v1/user')) {
      const token = options.headers?.Authorization?.replace(/^Bearer\s+/, '');
      const owner = owners[token];
      return jsonResponse(owner ? 200 : 401, owner || {});
    }
    const requestUrl = new URL(url);
    const owner = requestUrl.searchParams.get('user_id')?.replace(/^eq\./, '');
    seenOwners.push(owner);
    return jsonResponse(200, [{ id: `${owner}-conversation`, user_id: owner, title: 'Private' }]);
  };
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';

  try {
    for (const [token, expectedOwner] of [['token-a', 'user-a'], ['token-b', 'user-b']]) {
      const response = createResponse();
      await conversationsHandler({
        method: 'GET',
        headers: { authorization: `Bearer ${token}` }
      }, response);
      assert.equal(response.statusCode, 200);
      assert.equal(response.body.conversations[0].user_id, expectedOwner);
    }
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalAnonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalAnonKey;
  }

  assert.deepEqual(seenOwners, ['user-a', 'user-b']);
});

test('a user cannot load messages from a conversation owned by another account', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnonKey = process.env.SUPABASE_ANON_KEY;
  const queriedPaths = [];
  global.fetch = async (url) => {
    if (url.endsWith('/auth/v1/user')) {
      return jsonResponse(200, { id: 'user-a', email: 'a@example.com' });
    }
    const requestUrl = new URL(url);
    queriedPaths.push(requestUrl.pathname);
    assert.equal(requestUrl.searchParams.get('user_id'), 'eq.user-a');
    return jsonResponse(200, []);
  };
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';

  let response;
  try {
    response = createResponse();
    await messagesHandler({
      method: 'GET',
      headers: { authorization: 'Bearer token-a' },
      query: { conversationId: '00000000-0000-4000-8000-000000000001' }
    }, response);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalAnonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalAnonKey;
  }

  assert.equal(response.statusCode, 404);
  assert.equal(queriedPaths.length, 1);
});

test('deleting an owned conversation relies on the database message cascade', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnonKey = process.env.SUPABASE_ANON_KEY;
  const calls = [];
  const conversationId = '00000000-0000-4000-8000-000000000001';
  global.fetch = async (url, options = {}) => {
    const requestUrl = new URL(url);
    calls.push({ path: requestUrl.pathname, method: options.method || 'GET' });
    if (url.endsWith('/auth/v1/user')) {
      return jsonResponse(200, { id: 'user-a', email: 'a@example.com' });
    }
    if (requestUrl.pathname.endsWith('/conversations') && options.method === 'DELETE') {
      return jsonResponse(200, [{ id: conversationId }]);
    }
    if (requestUrl.pathname.endsWith('/conversations')) {
      return jsonResponse(200, [{ id: conversationId, title: 'Private' }]);
    }
    return jsonResponse(403, { message: 'Unexpected request' });
  };
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';

  let response;
  try {
    response = createResponse();
    await conversationsHandler({
      method: 'DELETE',
      headers: { authorization: 'Bearer token-a' },
      body: { id: conversationId }
    }, response);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalAnonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalAnonKey;
  }

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { success: true });
  assert.deepEqual(calls, [
    { path: '/auth/v1/user', method: 'GET' },
    { path: '/rest/v1/conversations', method: 'GET' },
    { path: '/rest/v1/conversations', method: 'DELETE' }
  ]);
});

test('assistant messages use the backend service key only after checking conversation ownership', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnonKey = process.env.SUPABASE_ANON_KEY;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    const authorization = options.headers instanceof Headers
      ? options.headers.get('Authorization')
      : options.headers?.Authorization;
    calls.push({ url, authorization });
    if (url.includes('/rest/v1/conversations?')) {
      return jsonResponse(200, [{ id: '00000000-0000-4000-8000-000000000001', title: 'Private' }]);
    }
    return jsonResponse(201, [{ id: 'message-id', role: 'assistant', content: 'Answer' }]);
  };
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-secret';

  let saved;
  try {
    saved = await saveConversationMessage({
      id: 'user-a',
      accessToken: 'user-access-token'
    }, '00000000-0000-4000-8000-000000000001', 'assistant', 'Answer');
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalAnonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalAnonKey;
    if (originalServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;
  }

  assert.equal(saved.role, 'assistant');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].authorization, 'Bearer user-access-token');
  assert.match(calls[0].url, /user_id=eq\.user-a/);
  assert.equal(calls[1].authorization, 'Bearer test-service-role-secret');
});
