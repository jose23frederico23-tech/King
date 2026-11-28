const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { once } = require('node:events');
const { iniciarServidor } = require('./king-ia');

function restoreEnvironment(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

test('local server starts without Groq credentials', async () => {
  const originalPort = process.env.PORT;
  const originalLordIA = process.env.LordIA;
  const originalGroqKey = process.env.GROQ_API_KEY;
  const originalGroqApi = process.env.GROQ_API;
  const probe = net.createServer();
  let server;

  try {
    await new Promise((resolve, reject) => {
      probe.once('error', reject);
      probe.listen(0, '127.0.0.1', resolve);
    });
    const port = probe.address().port;
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));

    process.env.PORT = String(port);
    process.env.LordIA = '';
    process.env.GROQ_API_KEY = '';
    process.env.GROQ_API = '';

    server = iniciarServidor();
    await once(server, 'listening');
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally {
    if (server?.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
    restoreEnvironment('PORT', originalPort);
    restoreEnvironment('LordIA', originalLordIA);
    restoreEnvironment('GROQ_API_KEY', originalGroqKey);
    restoreEnvironment('GROQ_API', originalGroqApi);
  }
});
