/**
 * REST polling adapter for a future backend.
 *
 * Expected API contract (adjust these paths to match your server):
 *   GET  /api/v1/gas/status
 *   GET  /api/v1/gas/readings?range=5m
 *   GET  /api/v1/gas/analytics?date=YYYY-MM-DD
 *   PUT  /api/v1/gas/config
 *   PUT  /api/v1/gas/alarm  { "enabled": true|false }
 *
 * GET /status response example:
 * {
 *   "reading": 86,
 *   "timestamp": "2026-11-06T15:16:00.000Z",
 *   "connected": true,
 *   "alarmCommanded": false,
 *   "config": { "warningThreshold": 150, "dangerThreshold": 200, "maxAdc": 255, "staleAfterMs": 10000 },
 *   "hardware": { "sensor": "online", "controller": "online", "connection": "stable" }
 * }
 *
 * Keep server timestamps ISO-8601 or epoch milliseconds and ADC readings numeric.
 */
export function createApiGasDataService({ baseUrl, pollIntervalMs = 1_000 }) {
  if (!baseUrl) throw new Error('An API base URL is required.');
  const root = baseUrl.replace(/\/$/, '');
  const listeners = new Set();
  let snapshot = null;
  let pollHandle = null;
  let requestInFlight = false;

  async function request(path, options = {}) {
    const response = await fetch(`${root}${path}`, {
      ...options,
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    });
    if (!response.ok) throw new Error(`API request failed (${response.status} ${response.statusText}).`);
    return response.status === 204 ? null : response.json();
  }

  function normalizeStatus(payload) {
    const timestamp = typeof payload.timestamp === 'number' ? payload.timestamp : Date.parse(payload.timestamp);
    const config = payload.config ?? {};
    const reading = payload.reading === null || payload.reading === undefined ? Number.NaN : Number(payload.reading);
    const connected = Boolean(payload.connected);
    const safeReading = Number.isFinite(reading) ? reading : null;
    const maxAdc = Number(config.maxAdc) || 255;
    const ageMs = Number.isFinite(timestamp) ? Math.max(0, Date.now() - timestamp) : Number.POSITIVE_INFINITY;
    let status = 'offline';
    if (connected && safeReading !== null) {
      if (safeReading >= Number(config.dangerThreshold ?? 200)) status = 'danger';
      else if (safeReading >= Number(config.warningThreshold ?? 150)) status = 'warning';
      else status = 'normal';
    }
    return {
      reading: connected ? safeReading : null,
      readingTimestamp: Number.isFinite(timestamp) ? timestamp : null,
      status,
      connected,
      stale: connected && ageMs > Number(config.staleAfterMs ?? 10_000),
      ageMs,
      alarmActive: Boolean(payload.alarmCommanded),
      alarmMode: payload.alarmMode ?? (payload.alarmCommanded ? 'manual' : 'off'),
      config: {
        warningThreshold: Number(config.warningThreshold ?? 150),
        dangerThreshold: Number(config.dangerThreshold ?? 200),
        maxAdc,
        staleAfterMs: Number(config.staleAfterMs ?? 10_000),
      },
      demoState: null,
      hardware: payload.hardware ?? { sensor: connected ? 'online' : 'offline', controller: 'unknown', connection: connected ? 'stable' : 'lost' },
      events: Array.isArray(payload.events) ? payload.events.slice(0, 8) : [],
      allEvents: Array.isArray(payload.events) ? payload.events : [],
      samples: Array.isArray(payload.samples) ? payload.samples : [],
      receivedAt: Date.now(),
      error: null,
    };
  }

  function emit() { listeners.forEach((listener) => listener(snapshot)); }

  async function refresh() {
    if (requestInFlight) return snapshot;
    requestInFlight = true;
    try {
      const payload = await request('/api/v1/gas/status');
      snapshot = normalizeStatus(payload);
      emit();
      return snapshot;
    } catch (error) {
      if (snapshot) snapshot = { ...snapshot, error: error.message };
      else snapshot = { error: error.message, status: 'offline', connected: false, reading: null, config: { warningThreshold: 150, dangerThreshold: 200, maxAdc: 255, staleAfterMs: 10_000 }, hardware: { sensor: 'offline', controller: 'unknown', connection: 'lost' }, events: [], allEvents: [], samples: [] };
      emit();
      throw error;
    } finally {
      requestInFlight = false;
    }
  }

  function subscribe(listener) {
    listeners.add(listener);
    if (snapshot) listener(snapshot);
    refresh().catch(() => {});
    if (pollHandle === null) pollHandle = globalThis.setInterval(() => refresh().catch(() => {}), pollIntervalMs);
    return () => listeners.delete(listener);
  }

  async function getReadings(rangeKey = '5m') {
    const result = await request(`/api/v1/gas/readings?range=${encodeURIComponent(rangeKey)}`);
    return Array.isArray(result.points) ? result.points : [];
  }

  async function getDailyReadings(dateString) {
    const result = await request(`/api/v1/gas/analytics?date=${encodeURIComponent(dateString)}`);
    return { points: Array.isArray(result.points) ? result.points : [], events: Array.isArray(result.events) ? result.events : [], isDemo: false };
  }

  async function updateConfig(config) {
    await request('/api/v1/gas/config', { method: 'PUT', body: JSON.stringify(config) });
    await refresh();
    return snapshot;
  }

  async function setAlarmEnabled(enabled) {
    await request('/api/v1/gas/alarm', { method: 'PUT', body: JSON.stringify({ enabled }) });
    await refresh();
  }

  async function retry() { return refresh(); }

  function destroy() {
    if (pollHandle !== null) globalThis.clearInterval(pollHandle);
    pollHandle = null;
    listeners.clear();
  }

  return { subscribe, getSnapshot: () => snapshot, getReadings, getDailyReadings, updateConfig, setAlarmEnabled, retry, destroy };
}
