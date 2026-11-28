const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 20;
const clients = new Map();

function getClientKey(request) {
  const forwardedFor = request.headers?.['x-forwarded-for'];
  const address = typeof forwardedFor === 'string'
    ? forwardedFor.split(',')[0].trim()
    : request.socket?.remoteAddress;
  return address || 'unknown';
}

function allowStudyRequest(request, now = Date.now()) {
  const clientKey = getClientKey(request);
  for (const [key, record] of clients) {
    if (record.windowStart + WINDOW_MS <= now) clients.delete(key);
  }

  let record = clients.get(clientKey);
  if (!record || record.windowStart + WINDOW_MS <= now) {
    record = { windowStart: now, count: 0 };
    clients.set(clientKey, record);
  }
  if (record.count >= MAX_REQUESTS_PER_WINDOW) return false;
  record.count += 1;
  return true;
}

module.exports = { allowStudyRequest };
