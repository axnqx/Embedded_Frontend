import { APP_CONFIG } from '../config.js';

const RANGE_MS = Object.freeze({ '1m': 60_000, '5m': 300_000, '30m': 1_800_000, '1h': 3_600_000 });
const MAX_EVENTS = 100;

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4_294_967_296;
  };
}

/**
 * Mock implementation of the gas data-service contract used by the UI.
 * Replace this adapter with apiGasDataService.js for real device data.
 */
export function createMockGasDataService() {
  const config = {
    warningThreshold: readStoredNumber('safesense.warningThreshold', APP_CONFIG.defaultWarningThreshold),
    dangerThreshold: readStoredNumber('safesense.dangerThreshold', APP_CONFIG.defaultDangerThreshold),
    staleAfterMs: readStoredNumber('safesense.staleAfterMs', APP_CONFIG.defaultStaleAfterMs),
    maxAdc: APP_CONFIG.adcMax,
  };

  let connected = true;
  let demoState = 'normal';
  let manualAlarmEnabled = false;
  let latestReading = 74;
  let latestTimestamp = Date.now();
  let tick = 0;
  let previousStatus = 'normal';
  let previousAlarmState = false;
  let intervalId = null;
  const listeners = new Set();
  const samples = [];
  const events = [];

  function addEvent(type, category, title, description, timestamp = Date.now()) {
    events.unshift({ id: makeId(), type, category, title, description, timestamp });
    if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
  }

  function getStatus(value = latestReading) {
    if (!connected) return 'offline';
    if (value >= config.dangerThreshold) return 'danger';
    if (value >= config.warningThreshold) return 'warning';
    return 'normal';
  }

  function isAlarmActive() {
    return getStatus() === 'danger' || manualAlarmEnabled;
  }

  function getSnapshot() {
    const now = Date.now();
    const status = getStatus();
    const alarmActive = isAlarmActive();
    const ageMs = now - latestTimestamp;
    return {
      reading: connected ? latestReading : null,
      readingTimestamp: latestTimestamp,
      status,
      connected,
      stale: connected && ageMs > config.staleAfterMs,
      ageMs,
      alarmActive,
      alarmMode: status === 'danger' ? 'automatic' : (manualAlarmEnabled ? 'manual' : 'off'),
      config: { ...config },
      demoState,
      hardware: {
        sensor: connected ? 'online' : 'offline',
        controller: 'online',
        connection: connected ? 'stable' : 'lost',
      },
      events: events.slice(0, 8),
      allEvents: [...events],
      samples: [...samples],
      receivedAt: now,
    };
  }

  function notify() {
    const snapshot = getSnapshot();
    listeners.forEach((listener) => listener(snapshot));
  }

  function updateStatusEvents() {
    const nextStatus = getStatus();
    if (nextStatus !== previousStatus) {
      const definitions = {
        normal: ['status-normal', 'safety', 'Gas level returned to normal', `Reading is below the warning threshold (${config.warningThreshold} ADC).`],
        warning: ['status-warning', 'safety', 'Warning threshold exceeded', `Reading reached ${latestReading} ADC. Warning threshold is ${config.warningThreshold} ADC.`],
        danger: ['status-danger', 'safety', 'Danger threshold exceeded', `Reading reached ${latestReading} ADC. Danger threshold is ${config.dangerThreshold} ADC.`],
        offline: ['sensor-offline', 'system', 'Sensor connection lost', 'No live sensor samples are being received.'],
      };
      const [type, category, title, description] = definitions[nextStatus];
      addEvent(type, category, title, description);
      previousStatus = nextStatus;
    }

    const nextAlarm = isAlarmActive();
    if (nextAlarm !== previousAlarmState) {
      addEvent(nextAlarm ? 'alarm-on' : 'alarm-off', 'system', nextAlarm ? 'Alarm command switched ON' : 'Alarm command switched OFF', nextAlarm ? 'The alarm output command is active.' : 'The alarm output command is inactive.');
      previousAlarmState = nextAlarm;
    }
  }

  function sample() {
    if (!connected) {
      notify();
      return;
    }
    tick += 1;
    const noise = Math.round((Math.random() - 0.5) * 10);
    const drift = Math.round(Math.sin(tick / 18) * 4);
    const target = {
      normal: 72 + drift + noise,
      warning: config.warningThreshold + 5 + Math.abs(noise) + Math.round(Math.sin(tick / 8) * 3),
      danger: config.dangerThreshold + 8 + Math.abs(noise) + Math.round(Math.sin(tick / 7) * 4),
    }[demoState];
    latestReading = Math.max(0, Math.min(config.maxAdc, target));
    latestTimestamp = Date.now();
    samples.push({ timestamp: latestTimestamp, value: latestReading });
    const cutoff = latestTimestamp - RANGE_MS['1h'];
    while (samples.length && samples[0].timestamp < cutoff) samples.shift();
    updateStatusEvents();
    notify();
  }

  function start() {
    if (intervalId !== null) return;
    latestTimestamp = Date.now();
    // Seed a short, explicitly simulated trace so the chart is useful immediately on load.
    for (let index = 60; index >= 0; index -= 1) {
      const timestamp = latestTimestamp - index * 5_000;
      const value = Math.max(0, Math.min(config.maxAdc, Math.round(72 + Math.sin(index / 5) * 5 + Math.cos(index / 8) * 3)));
      samples.push({ timestamp, value });
    }
    latestReading = samples[samples.length - 1].value;
    intervalId = globalThis.setInterval(sample, APP_CONFIG.mockSampleIntervalMs);
    updateStatusEvents();
    notify();
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('Listener must be a function.');
    listeners.add(listener);
    listener(getSnapshot());
    start();
    return () => listeners.delete(listener);
  }

  function setDemoState(nextState) {
    const allowed = ['normal', 'warning', 'danger', 'offline'];
    if (!allowed.includes(nextState)) throw new Error(`Unsupported demo state: ${nextState}`);
    demoState = nextState;
    connected = nextState !== 'offline';
    if (connected) {
      const startValue = nextState === 'danger' ? config.dangerThreshold + 8 : nextState === 'warning' ? config.warningThreshold + 5 : 72;
      latestReading = Math.min(config.maxAdc, startValue);
      latestTimestamp = Date.now();
      samples.push({ timestamp: latestTimestamp, value: latestReading });
    }
    updateStatusEvents();
    notify();
  }

  function setAlarmEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new TypeError('Alarm state must be boolean.');
    if (getStatus() === 'danger' && !enabled) {
      throw new Error('The alarm command cannot be switched off while the danger state is active.');
    }
    manualAlarmEnabled = enabled;
    updateStatusEvents();
    notify();
  }

  function updateConfig(nextConfig) {
    const warningThreshold = Number(nextConfig.warningThreshold);
    const dangerThreshold = Number(nextConfig.dangerThreshold);
    const staleAfterMs = Number(nextConfig.staleAfterMs);
    if (!Number.isInteger(warningThreshold) || warningThreshold < 1 || warningThreshold >= dangerThreshold) {
      throw new Error('Warning threshold must be a whole number and lower than the danger threshold.');
    }
    if (!Number.isInteger(dangerThreshold) || dangerThreshold > config.maxAdc || dangerThreshold <= warningThreshold) {
      throw new Error(`Danger threshold must be greater than warning and no higher than ${config.maxAdc}.`);
    }
    if (!Number.isInteger(staleAfterMs) || staleAfterMs < 2_000 || staleAfterMs > 120_000) {
      throw new Error('Stale-data threshold must be between 2 and 120 seconds.');
    }
    Object.assign(config, { warningThreshold, dangerThreshold, staleAfterMs });
    persistNumber('safesense.warningThreshold', warningThreshold);
    persistNumber('safesense.dangerThreshold', dangerThreshold);
    persistNumber('safesense.staleAfterMs', staleAfterMs);
    updateStatusEvents();
    notify();
    return getSnapshot();
  }

  function getReadings(rangeKey = '5m') {
    const range = RANGE_MS[rangeKey] ?? RANGE_MS['5m'];
    const from = Date.now() - range;
    return samples.filter((samplePoint) => samplePoint.timestamp >= from).map((point) => ({ ...point }));
  }

  async function getDailyReadings(dateString) {
    await delay(160);
    const selected = new Date(`${dateString}T12:00:00`);
    if (Number.isNaN(selected.getTime()) || selected.getTime() > Date.now() + 86_400_000) {
      return { points: [], events: [], isDemo: true };
    }
    const random = seededRandom(Number(dateString.replaceAll('-', '')) || 1);
    const points = [];
    const midnight = new Date(`${dateString}T00:00:00`).getTime();
    const now = Date.now();
    const todayKey = localDateKey(new Date());
    const isToday = dateString === todayKey;
    const finalIndex = isToday ? Math.min(95, Math.floor((now - midnight) / 900_000)) : 95;
    for (let index = 0; index <= finalIndex; index += 1) {
      // A few intentional gaps make missing telemetry visually distinct from a zero reading.
      if ((index >= 26 && index <= 28) || (index >= 69 && index <= 70)) {
        points.push({ timestamp: midnight + index * 900_000, value: null });
        continue;
      }
      let value = 68 + Math.round(random() * 20) + Math.round(Math.sin(index / 5) * 5);
      if (index >= 43 && index <= 46) value = config.warningThreshold + 4 + Math.round(random() * 9);
      if (index === 44 || index === 45) value = Math.min(config.maxAdc, config.dangerThreshold + 6 + Math.round(random() * 4));
      points.push({ timestamp: midnight + index * 900_000, value: Math.min(config.maxAdc, value) });
    }
    const dayEvents = [];
    let wasAbove = false;
    for (const point of points) {
      if (point.value === null) { wasAbove = false; continue; }
      const above = point.value >= config.warningThreshold;
      if (above && !wasAbove) {
        dayEvents.push({ id: `history-${point.timestamp}`, type: point.value >= config.dangerThreshold ? 'status-danger' : 'status-warning', category: 'safety', title: point.value >= config.dangerThreshold ? 'Danger threshold exceeded' : 'Warning threshold exceeded', description: `Sensor reading reached ${point.value} ADC.`, timestamp: point.timestamp });
      }
      wasAbove = above;
    }
    if (!isToday && dayEvents.length === 0) {
      dayEvents.push({ id: `history-normal-${midnight}`, type: 'status-normal', category: 'safety', title: 'Daily readings within normal range', description: 'No threshold exceedances were recorded in this sample set.', timestamp: midnight + 8 * 3_600_000 });
    }
    return { points, events: dayEvents, isDemo: true };
  }

  async function retry() {
    connected = demoState !== 'offline';
    if (connected) latestTimestamp = Date.now();
    notify();
    return getSnapshot();
  }

  function destroy() {
    if (intervalId !== null) globalThis.clearInterval(intervalId);
    intervalId = null;
    listeners.clear();
  }

  return { subscribe, getSnapshot, getReadings, getDailyReadings, updateConfig, setAlarmEnabled, setDemoState, retry, destroy };
}

function readStoredNumber(key, fallback) {
  try {
    const value = Number(globalThis.localStorage?.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function persistNumber(key, value) {
  try { globalThis.localStorage?.setItem(key, String(value)); } catch { /* Storage may be unavailable. */ }
}

function delay(milliseconds) {
  return new Promise((resolve) => globalThis.setTimeout(resolve, milliseconds));
}
