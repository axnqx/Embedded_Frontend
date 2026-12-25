/**
 * REST polling adapter for the SafeSense frontend.
 *
 * Read-only API exposed by backend/server.py and test/server.py:
 *   GET /latest
 *   GET /readings?limit=1000
 *
 * Timestamps may be ISO-8601 strings (with timezone) or epoch milliseconds.
 */
const RANGE_MS = Object.freeze({ '1m': 60_000, '5m': 300_000, '30m': 1_800_000, '1h': 3_600_000 });

export function createApiGasDataService({ baseUrl, pollIntervalMs = 1_000 } = {}) {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
    throw new Error('An API base URL is required.');
  }
  if (!Number.isFinite(pollIntervalMs) || pollIntervalMs < 250) {
    throw new Error('API poll interval must be at least 250 milliseconds.');
  }

  const root = baseUrl.trim().replace(/\/+$/, '');
  const listeners = new Set();
  let snapshot = null;
  let pollHandle = null;
  let requestInFlight = false;
  let destroyed = false;

  async function request(path, options = {}) {
    const response = await fetch(`${root}${path}`, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });

    if (!response.ok) {
      let detail = '';
      try {
        const body = await response.json();
        const message = body?.detail ?? body?.message;
        detail = message ? ` ${message}` : '';
      } catch { /* The server may return a non-JSON error body. */ }
      throw new Error(`API request failed (${response.status} ${response.statusText}).${detail}`);
    }
    if (response.status === 204) return null;

    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`API returned invalid JSON for ${path}.`);
    }
  }

  function parseTimestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function normalizePoint(point) {
    if (!point || typeof point !== 'object') return null;
    const timestamp = parseTimestamp(point.timestamp);
    const rawValue = point.value ?? point.adc_value;
    const value = rawValue === null || rawValue === undefined ? null : Number(rawValue);
    if (timestamp === null || (value !== null && !Number.isFinite(value))) return null;
    return { ...point, timestamp, value };
  }

  function getThresholds() {
    return {
      warningThreshold: snapshot?.config?.warningThreshold ?? 150,
      dangerThreshold: snapshot?.config?.dangerThreshold ?? 200,
    };
  }

  function deriveSafetyEvents(points) {
    const defaults = getThresholds();
    const events = [];
    let previousStatus = null;
    const orderedPoints = [...points].sort((a, b) => a.timestamp - b.timestamp);

    orderedPoints.forEach((point) => {
      if (point.value === null) {
        previousStatus = null;
        return;
      }

      const warningThreshold = Number(point.threshold ?? defaults.warningThreshold);
      const dangerThreshold = Number(point.critical_threshold ?? defaults.dangerThreshold);
      const status = point.alarm_status === 'critical' || point.value >= dangerThreshold
        ? 'danger'
        : point.alarm_status === 'warning' || point.value >= warningThreshold
          ? 'warning'
          : 'normal';
      if (status === previousStatus) return;

      if (status !== 'normal' || previousStatus !== null) {
        const title = status === 'danger'
          ? 'Danger threshold exceeded'
          : status === 'warning'
            ? 'Warning threshold exceeded'
            : 'Gas level returned to normal';
        events.push({
          id: `reading-${point.timestamp}-${status}`,
          type: `status-${status}`,
          category: 'safety',
          title,
          description: `Sensor reading was ${point.value} ADC.`,
          timestamp: point.timestamp,
        });
      }
      previousStatus = status;
    });

    return events;
  }

  function normalizeStatus(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('The /latest endpoint returned an empty or invalid response.');
    }

    const timestamp = parseTimestamp(payload.timestamp ?? payload.readingTimestamp);
    const config = payload.config && typeof payload.config === 'object' ? payload.config : {};
    const rawReading = payload.reading ?? payload.adc_value ?? payload.value;
    const reading = rawReading === null || rawReading === undefined
      ? null
      : Number(rawReading);
    const safeReading = reading !== null && Number.isFinite(reading) ? reading : null;
    const connected = typeof payload.connected === 'boolean'
      ? payload.connected
      : safeReading !== null;
    const warningThreshold = Number(config.warningThreshold ?? payload.threshold ?? 150);
    const dangerThreshold = Number(config.dangerThreshold ?? payload.critical_threshold ?? 190);
    const maxAdc = Number(config.maxAdc ?? 255);
    const staleAfterMs = Number(config.staleAfterMs ?? 10_000);
    const validConfig = Number.isFinite(warningThreshold)
      && Number.isFinite(dangerThreshold)
      && warningThreshold >= 0
      && dangerThreshold > warningThreshold
      && Number.isFinite(maxAdc) && maxAdc > 0
      && Number.isFinite(staleAfterMs) && staleAfterMs > 0;
    if (!validConfig) throw new Error('The /latest endpoint returned invalid threshold or ADC configuration.');

    const ageMs = timestamp === null
      ? Number.POSITIVE_INFINITY
      : Math.max(0, Date.now() - timestamp);
    let status = 'offline';
    if (connected && safeReading !== null) {
      if (safeReading >= dangerThreshold || payload.alarm_status === 'critical') status = 'danger';
      else if (safeReading >= warningThreshold) status = 'warning';
      else status = 'normal';
    }

    const events = Array.isArray(payload.events) ? payload.events : [];
    const samples = Array.isArray(payload.samples)
      ? payload.samples.map(normalizePoint).filter(Boolean)
      : [];

    return {
      reading: connected ? safeReading : null,
      readingTimestamp: timestamp,
      status,
      connected,
      stale: connected && (timestamp === null || ageMs > staleAfterMs),
      ageMs,
      alarmActive: typeof payload.alarmCommanded === 'boolean'
        ? payload.alarmCommanded
        : typeof payload.alarm_active === 'boolean'
          ? payload.alarm_active
          : null,
      alarmMode: payload.alarmMode ?? (payload.alarm_active === true ? 'automatic' : 'off'),
      config: { warningThreshold, dangerThreshold, maxAdc, staleAfterMs },
      demoState: null,
      hardware: payload.hardware && typeof payload.hardware === 'object'
        ? payload.hardware
        : {
            sensor: connected ? 'online' : 'offline',
            controller: 'unknown',
            connection: connected ? 'stable' : 'lost',
          },
      events: events.slice(0, 8),
      allEvents: events,
      samples,
      receivedAt: Date.now(),
      error: null,
    };
  }

  function emit() {
    if (destroyed) return;
    listeners.forEach((listener) => {
      try { listener(snapshot); }
      catch (error) { console.error('Gas data listener failed:', error); }
    });
  }

  async function refresh() {
    if (destroyed) return snapshot;
    if (requestInFlight) return snapshot;
    requestInFlight = true;
    try {
      const payload = await request('/latest');
      if (destroyed) return snapshot;
      snapshot = normalizeStatus(payload);
      emit();
      return snapshot;
    } catch (error) {
      if (destroyed) return snapshot;
      const message = error instanceof Error ? error.message : String(error);
      if (snapshot) {
        snapshot = { ...snapshot, error: message };
      } else {
        snapshot = {
          error: message,
          status: 'offline',
          connected: false,
          reading: null,
          readingTimestamp: null,
          stale: true,
          ageMs: Number.POSITIVE_INFINITY,
          alarmActive: false,
          config: {
            warningThreshold: 150,
            dangerThreshold: 200,
            maxAdc: 255,
            staleAfterMs: 10_000,
          },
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
    if (typeof listener !== 'function') throw new TypeError('Listener must be a function.');
    if (destroyed) throw new Error('The gas data service has been destroyed.');
    listeners.add(listener);
    if (snapshot) listener(snapshot);
    refresh().catch(() => {});
    if (pollHandle === null) {
      pollHandle = globalThis.setInterval(() => refresh().catch(() => {}), pollIntervalMs);
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && pollHandle !== null) {
        globalThis.clearInterval(pollHandle);
        pollHandle = null;
      }
    };
  }

  async function getReadings(rangeKey = '5m') {
    const allowedRanges = new Set(['1m', '5m', '30m', '1h']);
    if (!allowedRanges.has(rangeKey)) throw new Error(`Unsupported readings range: ${rangeKey}`);
    const result = await request('/readings?limit=1000');
    const readings = Array.isArray(result) ? result : result?.readings;
    if (!Array.isArray(readings)) return [];
    const cutoff = Date.now() - RANGE_MS[rangeKey];
    return readings
      .map(normalizePoint)
      .filter((point) => point && point.timestamp >= cutoff);
  }

  async function getDailyReadings(dateString) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
      throw new Error('Analytics date must use YYYY-MM-DD format.');
    }
    const localDate = new Date(`${dateString}T12:00:00`);
    const timezoneOffset = localDate.getTimezoneOffset();
    const result = await request(
      `/readings?date=${encodeURIComponent(dateString)}&timezone_offset=${timezoneOffset}&limit=1000`,
    );
    const readings = Array.isArray(result) ? result : result?.readings;
    const points = (Array.isArray(readings) ? readings : [])
      .map(normalizePoint)
      .filter((point) => {
        if (!point) return false;
        const date = new Date(point.timestamp);
        const localDate = [
          date.getFullYear(),
          String(date.getMonth() + 1).padStart(2, '0'),
          String(date.getDate()).padStart(2, '0'),
        ].join('-');
        return localDate === dateString;
      })
      .sort((a, b) => a.timestamp - b.timestamp);
    return {
      points,
      events: Array.isArray(result?.events) && result.events.length
        ? result.events
        : deriveSafetyEvents(points),
      isDemo: false,
    };
  }

  async function getEvents() {
    const result = await request('/readings?limit=1000');
    const readings = Array.isArray(result) ? result : result?.readings;
    const points = (Array.isArray(readings) ? readings : [])
      .map(normalizePoint)
      .filter(Boolean);
    return deriveSafetyEvents(points).reverse();
  }

  async function updateConfig(config) {
    const warningThreshold = Number(config?.warningThreshold);
    const dangerThreshold = Number(config?.dangerThreshold);
    const staleAfterMs = Number(config?.staleAfterMs);
    if (!Number.isInteger(warningThreshold) || warningThreshold < 0
      || !Number.isInteger(dangerThreshold) || dangerThreshold <= warningThreshold
      || !Number.isInteger(staleAfterMs) || staleAfterMs < 2_000 || staleAfterMs > 120_000) {
      throw new Error('Invalid configuration. Warning must be below Danger, and stale timing must be 2–120 seconds.');
    }
    throw new Error('The connected backend does not support saving configuration.');
  }

  async function setAlarmEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new TypeError('Alarm state must be boolean.');
    if (snapshot?.status === 'danger' && !enabled) {
      throw new Error('The alarm cannot be switched off while a danger state is active.');
    }
    throw new Error('The connected backend does not support alarm control.');
  }

  async function retry() {
    return refresh();
  }

  function destroy() {
    destroyed = true;
    if (pollHandle !== null) globalThis.clearInterval(pollHandle);
    pollHandle = null;
    listeners.clear();
  }

  return {
    subscribe,
    getSnapshot: () => snapshot,
    getReadings,
    getDailyReadings,
    getEvents,
    updateConfig,
    setAlarmEnabled,
    retry,
    destroy,
  };
}
