const API_BASE_URL = 'http://127.0.0.1:8000';

async function getJson(path, signal) {
  const response = await fetch(`${API_BASE_URL}${path}`, { signal });
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = typeof body.detail === 'string' ? body.detail : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return body;
}

export function getServices(signal) {
  return getJson('/api/services', signal);
}

export function getSummary(signal) {
  return getJson('/api/summary', signal);
}

export function getDataQuality(signal) {
  return getJson('/api/data-quality', signal);
}

export function getHealth(signal) {
  return getJson('/api/health', signal);
}

export function getUsage(filters, signal) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  const query = params.toString();
  return getJson(`/api/usage${query ? `?${query}` : ''}`, signal);
}
