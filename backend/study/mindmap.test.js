const test = require('node:test');
const assert = require('node:assert/strict');
const { validateInput, validateMindmap } = require('./mindmap');
const mindmapHandler = require('../../api/study/mindmap');

test('accepts a topic with optional reference text and variable branches', () => {
  assert.equal(validateInput({
    topic: 'Sistema digestivo',
    sourceText: 'Material de referência',
    depth: 'detailed',
    complexity: 'intermediate'
  }), null);

  const result = validateMindmap({
    title: 'Sistema digestivo',
    branches: [
      { title: 'Digestão', children: [{ title: 'Etapas' }] },
      { title: 'Órgãos' }
    ]
  });
  assert.deepEqual(result.data.branches.map((branch) => branch.title), ['Digestão', 'Órgãos']);
});

test('rejects invalid depth, empty trees, and excessive tree sizes', () => {
  assert.match(validateInput({
    topic: 'Sistema digestivo',
    depth: 'unlimited',
    complexity: 'simple'
  }), /detalhe/i);

  assert.ok(validateMindmap({ title: 'Tema', branches: [] }).error);
  assert.ok(validateMindmap({
    title: 'Tema',
    branches: Array.from({ length: 121 }, (_, index) => ({ title: `Ramo ${index}` }))
  }).error);
});

test('the Vercel handler uses LordIA and returns a validated Groq result', async () => {
  const originalFetch = global.fetch;
  const originalLordIA = process.env.LordIA;
  const originalGroqKey = process.env.GROQ_API_KEY;
  const originalModel = process.env.GROQ_MODEL;
  const originalSupabaseUrl = process.env.SUPABASE_URL;
  const originalSupabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  let authorization;
  let requestBody;
  let quotaFeature;
  const response = {
    headers: {},
    statusCode: 0,
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };

  global.fetch = async (url, options = {}) => {
    if (url.endsWith('/auth/v1/user')) {
      return { ok: true, status: 200, async text() { return JSON.stringify({ id: 'user-test', email: 'test@example.com' }); } };
    }
    if (url.endsWith('/rest/v1/rpc/consume_ai_message')) {
      quotaFeature = JSON.parse(options.body).p_feature;
      return { ok: true, status: 200, async text() { return 'true'; } };
    }
    if (url.endsWith('/rest/v1/study_materials')) {
      return { ok: true, status: 201, async text() { return JSON.stringify([{ id: 'material-test' }]); } };
    }
    authorization = options.headers.Authorization;
    requestBody = JSON.parse(options.body);
    return {
      ok: true,
      async json() {
        return {
          choices: [{
            message: {
              content: JSON.stringify({
                title: 'Fotossíntese',
                branches: [{ title: 'Luz solar', children: [] }]
              })
            }
          }]
        };
      }
    };
  };
  process.env.LordIA = 'test-LordIA';
  process.env.GROQ_API_KEY = 'test-fallback-key';
  process.env.GROQ_MODEL = 'test-model';
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';

  try {
    await mindmapHandler({
      method: 'POST',
      headers: { authorization: 'Bearer test-access-token' },
      body: { topic: 'Fotossíntese', depth: 'normal', complexity: 'simple' }
    }, response);
  } finally {
    global.fetch = originalFetch;
    if (originalLordIA === undefined) delete process.env.LordIA;
    else process.env.LordIA = originalLordIA;
    if (originalGroqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalGroqKey;
    if (originalModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = originalModel;
    if (originalSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalSupabaseUrl;
    if (originalSupabaseAnonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalSupabaseAnonKey;
  }

  assert.equal(authorization, 'Bearer test-LordIA');
  assert.equal(quotaFeature, 'mindmap');
  assert.equal(requestBody.model, 'test-model');
  assert.equal(requestBody.response_format.type, 'json_schema');
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.title, 'Fotossíntese');
});
