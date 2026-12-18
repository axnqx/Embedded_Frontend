import { dateKey } from '../ui/formatters.js';

const RANGE_MS = Object.freeze({
  '1m': 60_000,
  '5m': 300_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
});

const RANGE_LIMIT = Object.freeze({ '1m': 120, '5m': 600, '30m': 1_000, '1h': 1_000 });

/** Adapter for the local FastAPI contract: /readings, /latest, /health. */
export function createApiGasDataService({ baseUrl, pollIntervalMs = 1_000 }) {
  if (!baseUrl) throw new Error('An API base URL is required.');
  const root = baseUrl.replace(/\/$/, '');
  const listeners = new Set();
  const config = { warningThreshold: 150, dangerThreshold: 190, maxAdc: 255, staleAfterMs: 10_000 };
  let snapshot = null;
  let pollHandle = null;
  let requestInFlight = false;

  async function request(path) {
    const response = await fetch(`${root}${path}`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`API request failed (${response.status} ${response.statusText}).`);
    return response.json();
  }

  function toPoint(row) {
    const value = Number(row?.adc_value ?? row?.ADC_val ?? row?.value);
    const timestamp = typeof row?.timestamp === 'number' ? row.timestamp : Date.parse(row?.timestamp);
    return Number.isFinite(value) && Number.isFinite(timestamp) ? { timestamp, value } : null;
  }

  function uiStatus(status, value) {
    if (status === 'critical' || status === 'danger' || value >= config.dangerThreshold) return 'danger';
    if (status === 'warning' || value >= config.warningThreshold) return 'warning';
    return status === 'recovered' ? 'normal' : 'normal';
  }

  function buildEvents(points) {
    const events = [];
    let previous = null;
    for (const point of points) {
      const status = point.value >= config.dangerThreshold ? 'danger' : point.value >= config.warningThreshold ? 'warning' : 'normal';
      if (previous !== null && status !== previous) {
        events.push({
          id: `${status}-${point.timestamp}`,
          type: `status-${status}`,
          category: 'safety',
          title: status === 'danger' ? 'Critical threshold exceeded' : status === 'warning' ? 'Warning threshold exceeded' : 'Gas level returned to normal',
          description: `Reading is ${point.value} ADC.`,
          timestamp: point.timestamp,
        });
      }
      previous = status;
    }
    return events.reverse();
  }

  function buildSnapshot(rows) {
    const points = rows.map(toPoint).filter(Boolean);
    const latest = points.at(-1) ?? null;
    const latestRow = rows.at(-1) ?? {};
    const connected = latest !== null;
    const ageMs = latest ? Math.max(0, Date.now() - latest.timestamp) : Number.POSITIVE_INFINITY;
    const status = connected ? uiStatus(latestRow.alarm_status, latest.value) : 'offline';
    const events = buildEvents(points);
    return {
      reading: latest?.value ?? null,
      readingTimestamp: latest?.timestamp ?? null,
      status,
      connected,
      stale: connected && ageMs > config.staleAfterMs,
      ageMs,
      alarmActive: status === 'danger',
      alarmMode: status === 'danger' ? 'automatic' : 'off',
      config: { ...config },
      demoState: null,
      hardware: { sensor: connected ? 'online' : 'offline', controller: 'unknown', connection: connected ? 'stable' : 'lost' },
      events: events.slice(0, 8),
      allEvents: events,
      samples: points.slice(-120),
      receivedAt: Date.now(),
      error: null,
    };
  }

  function emit() { listeners.forEach((listener) => listener(snapshot)); }

  async function refresh() {
    if (requestInFlight) return snapshot;
    requestInFlight = true;
    try {
      const result = await request('/readings?limit=1000');
      snapshot = buildSnapshot(Array.isArray(result.readings) ? result.readings : []);
      emit();
      return snapshot;
    } catch (error) {
      snapshot = snapshot
        ? { ...snapshot, error: error.message }
        : { error: error.message, status: 'offline', connected: false, reading: null, config: { ...config }, hardware: { sensor: 'offline', controller: 'unknown', connection: 'lost' }, events: [], allEvents: [], samples: [] };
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
    const result = await request(`/readings?limit=${RANGE_LIMIT[rangeKey] ?? 300}`);
    const cutoff = Date.now() - (RANGE_MS[rangeKey] ?? RANGE_MS['5m']);
    return (Array.isArray(result.readings) ? result.readings : []).map(toPoint).filter((point) => point && point.timestamp >= cutoff);
  }

  async function getDailyReadings(dateString) {
    const points = (await getReadings('1h')).filter((point) => dateKey(new Date(point.timestamp)) === dateString);
    return { points, events: buildEvents(points), isDemo: false };
  }

  async function updateConfig(nextConfig) {
    Object.assign(config, { warningThreshold: Number(nextConfig.warningThreshold), dangerThreshold: Number(nextConfig.dangerThreshold), staleAfterMs: Number(nextConfig.staleAfterMs) });
    return refresh();
  }

  async function setAlarmEnabled() {
    // Alarm state is hardware-owned; this API has no local override endpoint.
    return refresh();
  }

  function destroy() {
    if (pollHandle !== null) globalThis.clearInterval(pollHandle);
    pollHandle = null;
    listeners.clear();
  }

  return { subscribe, getSnapshot: () => snapshot, getReadings, getDailyReadings, updateConfig, setAlarmEnabled, retry: refresh, destroy };
}
