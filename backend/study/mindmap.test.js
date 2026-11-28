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
  let authorization;
  let requestBody;
  const response = {
    headers: {},
    statusCode: 0,
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };

  global.fetch = async (url, options) => {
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

  try {
    await mindmapHandler({
      method: 'POST',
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
  }

  assert.equal(authorization, 'Bearer test-LordIA');
  assert.equal(requestBody.model, 'test-model');
  assert.equal(requestBody.response_format.type, 'json_schema');
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.title, 'Fotossíntese');
});
