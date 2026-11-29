import { dateKey } from '../ui/formatters.js';

const RANGE_MS = Object.freeze({
  '1m': 60_000,
  '5m': 300_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
});

const RANGE_LIMIT = Object.freeze({
  '1m': 120,
  '5m': 600,
  '30m': 1_000,
  '1h': 1_000,
});

/**
 * REST polling adapter mapped to the simple FastAPI server endpoints:
 *   GET /readings?limit=1..1000
 *   GET /latest
 *   GET /health
 *
 * Normalizes rows from either { timestamp, ADC_val } or { timestamp, value }.
 */
export function createApiGasDataService({ baseUrl, pollIntervalMs = 1_000 }) {
  if (!baseUrl) throw new Error('An API base URL is required.');
  const root = baseUrl.replace(/\/$/, '');
  const listeners = new Set();
  const localConfig = {
    warningThreshold: 150,
    dangerThreshold: 200,
    maxAdc: 255,
    staleAfterMs: 10_000,
  };
  let localAlarm = false;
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

  function toPoint(row) {
    const raw = row?.ADC_val ?? row?.value;
    const value = raw === null || raw === undefined || raw === '' ? Number.NaN : Number(raw);
    const timestamp = typeof row?.timestamp === 'number' ? row.timestamp : Date.parse(row?.timestamp);
    if (!Number.isFinite(value) || !Number.isFinite(timestamp)) return null;
    return { timestamp, value };
  }

  function buildEvents(points, warn, danger) {
    const events = [];
    let prevState = null;
    for (const point of points) {
      const state = point.value >= danger ? 'danger' : point.value >= warn ? 'warning' : 'normal';
      if (prevState !== null && state !== prevState) {
        const title = state === 'danger'
          ? 'Danger threshold exceeded'
          : state === 'warning'
            ? 'Warning threshold exceeded'
            : 'Gas level returned to normal';
        const description = state === 'normal'
          ? `Reading dropped to ${point.value} ADC.`
          : `Reading reached ${point.value} ADC.`;
        events.push({
          id: `${state}-${point.timestamp}`,
          type: `status-${state}`,
          category: 'safety',
          title,
          description,
          timestamp: point.timestamp,
        });
      }
      prevState = state;
    }
    return events.reverse();
  }

  function buildSnapshot(points) {
    const latest = points.length ? points[points.length - 1] : null;
    const connected = latest !== null;
    const ageMs = latest ? Math.max(0, Date.now() - latest.timestamp) : Number.POSITIVE_INFINITY;
    let status = 'offline';
    if (connected) {
      if (latest.value >= localConfig.dangerThreshold) status = 'danger';
      else if (latest.value >= localConfig.warningThreshold) status = 'warning';
      else status = 'normal';
    }
    const events = buildEvents(points, localConfig.warningThreshold, localConfig.dangerThreshold);
    const alarmActive = localAlarm || (connected && latest.value >= localConfig.dangerThreshold);

    return {
      reading: connected ? latest.value : null,
      readingTimestamp: latest ? latest.timestamp : null,
      status,
      connected,
      stale: connected && ageMs > localConfig.staleAfterMs,
      ageMs,
      alarmActive,
      alarmMode: alarmActive ? 'manual' : 'off',
      config: { ...localConfig },
      demoState: null,
      hardware: {
        sensor: connected ? 'online' : 'offline',
        controller: 'online',
        connection: connected ? 'stable' : 'lost',
      },
      events: events.slice(0, 8),
      allEvents: events,
      samples: points.slice(-20),
      receivedAt: Date.now(),
      error: null,
    };
  }

  function emit() { listeners.forEach((listener) => listener(snapshot)); }

  async function refresh() {
    if (requestInFlight) return snapshot;
    requestInFlight = true;
    try {
      const result = await request('/readings?limit=200');
      const rows = Array.isArray(result.readings) ? result.readings : [];
      const points = rows.map(toPoint).filter(Boolean);
      snapshot = buildSnapshot(points);
      emit();
      return snapshot;
    } catch (error) {
      if (snapshot) snapshot = { ...snapshot, error: error.message };
      else {
        snapshot = {
          error: error.message,
          status: 'offline',
          connected: false,
          reading: null,
          config: { ...localConfig },
          hardware: { sensor: 'offline', controller: 'unknown', connection: 'lost' },
          events: [],
          allEvents: [],
          samples: [],
        };
      }
      emit();
      throw error;
    } finally {
      requestInFlight = false;
    }
  }

  function subscribe(listener) {
    listeners.add(listener);
    if (snapshot) listener(snapshot);
    refresh().catch(() => { });
    if (pollHandle === null) pollHandle = globalThis.setInterval(() => refresh().catch(() => { }), pollIntervalMs);
    return () => listeners.delete(listener);
  }

  async function getReadings(rangeKey = '5m') {
    const limit = RANGE_LIMIT[rangeKey] ?? 300;
    const rangeMs = RANGE_MS[rangeKey] ?? 300_000;
    const cutoff = Date.now() - rangeMs;
    const result = await request(`/readings?limit=${limit}`);
    const rows = Array.isArray(result.readings) ? result.readings : [];
    return rows.map(toPoint).filter((point) => point !== null && point.timestamp >= cutoff);
  }

  async function getDailyReadings(dateString) {
    const result = await request('/readings?limit=1000');
    const rows = Array.isArray(result.readings) ? result.readings : [];
    const points = rows
      .map(toPoint)
      .filter((point) => point !== null && dateKey(new Date(point.timestamp)) === dateString);
    const events = buildEvents(points, localConfig.warningThreshold, localConfig.dangerThreshold);
    return { points, events, isDemo: false };
  }

  async function updateConfig(nextConfig) {
    const warningThreshold = Number(nextConfig.warningThreshold);
    const dangerThreshold = Number(nextConfig.dangerThreshold);
    const staleAfterMs = Number(nextConfig.staleAfterMs);
    if (!Number.isInteger(warningThreshold) || warningThreshold < 0 || warningThreshold >= dangerThreshold) {
      throw new Error('Warning threshold must be a whole number lower than danger threshold.');
    }
    if (!Number.isInteger(dangerThreshold) || dangerThreshold > localConfig.maxAdc) {
      throw new Error(`Danger threshold must be no higher than ${localConfig.maxAdc}.`);
    }
    if (!Number.isInteger(staleAfterMs) || staleAfterMs < 1_000) {
      throw new Error('Stale timeout must be at least 1 second.');
    }
    Object.assign(localConfig, { warningThreshold, dangerThreshold, staleAfterMs });
    return refresh();
  }

  async function setAlarmEnabled(enabled) {
    localAlarm = Boolean(enabled);
    if (snapshot) {
      const alarmActive = localAlarm || (snapshot.connected && snapshot.reading >= localConfig.dangerThreshold);
      snapshot = { ...snapshot, alarmActive, alarmMode: alarmActive ? 'manual' : 'off' };
      emit();
    }
  }

  async function retry() { return refresh(); }

  function destroy() {
    if (pollHandle !== null) globalThis.clearInterval(pollHandle);
    pollHandle = null;
    listeners.clear();
  }

  return { subscribe, getSnapshot: () => snapshot, getReadings, getDailyReadings, updateConfig, setAlarmEnabled, retry, destroy };
}
