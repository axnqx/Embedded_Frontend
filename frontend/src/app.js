import { APP_CONFIG } from './config.js';
import { createMockGasDataService } from './data/mockGasDataService.js';
import { createApiGasDataService } from './data/apiGasDataService.js';
import { bindChartTooltip, drawGasChart } from './ui/chart.js';
import { clamp, dateKey, formatDate, formatRelativeTime, formatTimestamp, formatTime } from './ui/formatters.js';

const service = APP_CONFIG.dataSource === 'api'
  ? createApiGasDataService({ baseUrl: APP_CONFIG.apiBaseUrl, pollIntervalMs: APP_CONFIG.apiPollIntervalMs })
  : createMockGasDataService();

const RANGE_MS = Object.freeze({ '1m': 60_000, '5m': 300_000, '30m': 1_800_000, '1h': 3_600_000 });
const STATUS_COPY = Object.freeze({
  normal: {
    title: 'All systems normal',
    description: 'No unusual gas levels detected. Your home is currently safe.',
    label: 'NORMAL',
    reading: 'Normal',
  },
  warning: {
    title: 'Gas level rising',
    description: 'The reading has reached the warning threshold. Check the area and monitor closely.',
    label: 'WARNING',
    reading: 'Warning',
  },
  danger: {
    title: 'GAS LEAK DETECTED!',
    description: 'The danger threshold has been exceeded. Leave the area and follow the emergency instructions below.',
    label: 'DANGER',
    reading: 'Danger',
  },
  offline: {
    title: 'Connection lost',
    description: 'The sensor is not sending data. Current gas conditions cannot be confirmed.',
    label: 'OFFLINE',
    reading: 'Sensor offline',
  },
});

const state = {
  snapshot: null,
  selectedRange: '5m',
  analyticsDate: dateKey(new Date()),
  analyticsData: null,
  analyticsRequestId: 0,
  liveChartRequestId: 0,
  liveChartHasRendered: false,
  eventFilter: 'all',
  activeView: 'dashboard',
  toastTimer: null,
  lastSnapshotError: null,
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const elements = {
  banner: $('#safety-banner'),
  bannerIcon: $('#banner-icon'),
  bannerTitle: $('#banner-title'),
  bannerDescription: $('#banner-description'),
  bannerState: $('#banner-state'),
  currentReading: $('#current-reading'),
  readingStatus: $('#reading-status'),
  meter: $('#reading-meter'),
  meterFill: $('#reading-meter-fill'),
  warningMarker: $('#warning-meter-marker'),
  dangerMarker: $('#danger-meter-marker'),
  warningMeterLabel: $('#meter-warning-label'),
  dangerMeterLabel: $('#meter-danger-label'),
  maxMeterLabel: $('#meter-max-label'),
  warningThresholdValue: $('#warning-threshold-value'),
  dangerThresholdValue: $('#danger-threshold-value'),
  lastUpdated: $('#last-updated'),
  alarmToggle: $('#alarm-toggle'),
  alarmStatusDot: $('#alarm-status-dot'),
  alarmStatusText: $('#alarm-status-text'),
  alarmDescription: $('#alarm-description'),
  alarmControlNote: $('#alarm-control-note'),
  alarmIconWrap: $('#alarm-icon-wrap'),
  liveChart: $('#live-chart'),
  liveChartTooltip: $('#live-chart-tooltip'),
  liveChartEmpty: $('#live-chart-empty'),
  liveChartError: $('#live-chart-error'),
  liveChartLoading: $('#live-chart-loading'),
  liveChartFrame: $('#live-chart-frame'),
  chartStaleLabel: $('#chart-stale-label'),
  chartSampleCount: $('#chart-sample-count'),
  emergencyInstructions: $('#emergency-instructions'),
  connectionIndicator: $('#connection-indicator'),
  connectionLabel: $('#connection-label'),
  notificationDot: $('#notification-dot'),
  eventCount: $('#event-count'),
  recentEvents: $('#recent-event-list'),
  fullEvents: $('#full-event-list'),
  eventTotal: $('#event-total'),
  sidebarDeviceDot: $('#sidebar-device-dot'),
  sidebarDeviceLabel: $('#sidebar-device-label'),
  sidebarDeviceId: $('#sidebar-device-id'),
  sensorHealth: $('#sensor-health'),
  controllerHealth: $('#controller-health'),
  connectionHealth: $('#connection-health'),
  healthSummary: $('#health-summary'),
  analyticsDate: $('#analytics-date'),
  analyticsAverage: $('#analytics-average'),
  analyticsMaximum: $('#analytics-maximum'),
  analyticsCrossings: $('#analytics-crossings'),
  analyticsChart: $('#analytics-chart'),
  analyticsTooltip: $('#analytics-chart-tooltip'),
  analyticsChartEmpty: $('#analytics-chart-empty'),
  analyticsChartError: $('#analytics-chart-error'),
  analyticsChartLoading: $('#analytics-chart-loading'),
  analyticsSampleCount: $('#analytics-sample-count'),
  analyticsChartTitle: $('#analytics-chart-title'),
  analyticsDateBadge: $('#analytics-date-badge'),
  analyticsEventDate: $('#analytics-event-date'),
  analyticsEvents: $('#analytics-event-list'),
  thresholdForm: $('#threshold-form'),
  warningInput: $('#warning-threshold-input'),
  dangerInput: $('#danger-threshold-input'),
  staleInput: $('#stale-threshold-input'),
  settingsFeedback: $('#settings-feedback'),
  demoPanel: $('#demo-panel'),
  topbarDate: $('#topbar-date'),
  breadcrumbCurrent: $('#breadcrumb-current'),
  globalAlert: $('#global-safety-alert'),
  globalAlertSymbol: $('#global-alert-symbol'),
  globalAlertTitle: $('#global-alert-title'),
  globalAlertDescription: $('#global-alert-description'),
};

function toTimestamp(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function showToast(message, tone = 'info') {
  const region = $('#toast-region');
  const toast = document.createElement('div');
  toast.className = `toast${tone === 'warning' ? ' is-warning' : ''}${tone === 'danger' ? ' is-danger' : ''}`;
  toast.textContent = message;
  region.append(toast);
  globalThis.setTimeout(() => toast.remove(), 3_600);
}

function setActiveView(viewName) {
  if (!['dashboard', 'analytics', 'events', 'settings'].includes(viewName)) return;
  state.activeView = viewName;
  $$('.view-section').forEach((section) => {
    const active = section.dataset.page === viewName;
    section.classList.toggle('is-visible', active);
    section.hidden = !active;
  });
  $$('[data-view]').forEach((button) => {
    const active = button.dataset.view === viewName;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  elements.breadcrumbCurrent.textContent = ({ dashboard: 'Dashboard', analytics: 'Analytics', events: 'Event log', settings: 'Settings' })[viewName];
  renderGlobalSafetyAlert();
  if (viewName === 'analytics' && !state.analyticsData) loadAnalytics();
  if (viewName === 'dashboard') refreshLiveChart();
}

function statusIcon(status) {
  return {
    normal: '<svg viewBox="0 0 24 24"><path d="m5 12 4.5 4.5L19 7"/></svg>',
    warning: '<svg viewBox="0 0 24 24"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/></svg>',
    danger: '<svg viewBox="0 0 24 24"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/></svg>',
    offline: '<svg viewBox="0 0 24 24"><path d="m3 3 18 18M8.5 8.5a5 5 0 0 1 7 7M5 5a10 10 0 0 1 14 14"/><path d="M12 20h.01"/></svg>',
  }[status] ?? '';
}

function setThresholdValue(element, value) {
  element.replaceChildren(document.createTextNode(String(value)), Object.assign(document.createElement('small'), { textContent: ' ADC' }));
}

function renderGlobalSafetyAlert() {
  const snapshot = state.snapshot;
  if (!snapshot) return;
  const status = snapshot.status;
  const shouldShow = state.activeView !== 'dashboard' && ['warning', 'danger', 'offline'].includes(status);
  elements.globalAlert.hidden = !shouldShow;
  if (!shouldShow) return;
  const copy = STATUS_COPY[status] ?? STATUS_COPY.offline;
  elements.globalAlert.className = `global-safety-alert status-${status}`;
  elements.globalAlertSymbol.textContent = status === 'offline' ? '×' : '!';
  elements.globalAlertTitle.textContent = copy.title;
  elements.globalAlertDescription.textContent = copy.description;
}

function renderSafetyStatus(snapshot) {
  const status = STATUS_COPY[snapshot.status] ? snapshot.status : 'offline';
  const copy = STATUS_COPY[status];
  elements.banner.className = `safety-banner status-${status}`;
  elements.bannerIcon.innerHTML = statusIcon(status);
  elements.bannerTitle.textContent = copy.title;
  elements.bannerDescription.textContent = copy.description;
  elements.bannerState.textContent = copy.label;
  elements.currentReading.textContent = snapshot.reading === null ? '—' : String(Math.round(snapshot.reading));
  elements.readingStatus.className = `reading-status status-${status}`;
  const statusSymbol = $('.status-symbol', elements.readingStatus);
  statusSymbol.textContent = ({ normal: '✓', warning: '!', danger: '!', offline: '×' })[status];
  elements.readingStatus.lastElementChild.textContent = copy.reading;

  const maxAdc = snapshot.config.maxAdc ?? APP_CONFIG.adcMax;
  const warning = snapshot.config.warningThreshold;
  const danger = snapshot.config.dangerThreshold;
  const reading = snapshot.reading;
  const percentage = reading === null ? 0 : clamp((reading / maxAdc) * 100, 0, 100);
  elements.meterFill.style.width = `${percentage}%`;
  elements.meterFill.className = `meter-fill status-${status}`;
  elements.warningMarker.style.left = `${clamp((warning / maxAdc) * 100, 0, 100)}%`;
  elements.dangerMarker.style.left = `${clamp((danger / maxAdc) * 100, 0, 100)}%`;
  elements.warningMeterLabel.textContent = `Warning ${warning}`;
  elements.dangerMeterLabel.textContent = `Danger ${danger}`;
  elements.maxMeterLabel.textContent = `${maxAdc} ADC`;
  setThresholdValue(elements.warningThresholdValue, warning);
  setThresholdValue(elements.dangerThresholdValue, danger);
  elements.meter.setAttribute('aria-valuemax', String(maxAdc));
  elements.meter.setAttribute('aria-valuenow', String(reading ?? 0));
  elements.meter.setAttribute('aria-valuetext', reading === null ? 'Sensor offline' : `${Math.round(reading)} ADC, ${copy.reading}`);
  elements.lastUpdated.textContent = snapshot.readingTimestamp ? formatRelativeTime(snapshot.readingTimestamp) : 'No recent data';
  elements.emergencyInstructions.hidden = status !== 'danger';
  renderGlobalSafetyAlert();
}

function renderAlarm(snapshot) {
  const status = snapshot.status;
  const unavailable = status === 'offline';
  const active = Boolean(snapshot.alarmActive);
  elements.alarmToggle.setAttribute('aria-checked', String(active));
  elements.alarmToggle.disabled = unavailable || (status === 'danger' && active);
  elements.alarmStatusDot.classList.toggle('is-active', active);
  elements.alarmIconWrap.classList.toggle('is-active', active);
  if (unavailable) {
    elements.alarmStatusText.textContent = 'Alarm status unavailable';
    elements.alarmDescription.textContent = 'The sensor connection is lost. Output state cannot be verified.';
    elements.alarmControlNote.textContent = 'Connection required';
  } else if (status === 'danger' && active) {
    elements.alarmStatusText.textContent = 'Alarm is ON';
    elements.alarmDescription.textContent = 'Automatically commanded ON because the danger threshold was exceeded.';
    elements.alarmControlNote.textContent = 'Forced ON by danger state';
  } else if (status === 'danger') {
    elements.alarmStatusText.textContent = 'Alarm command not confirmed';
    elements.alarmDescription.textContent = 'Danger is detected, but the backend has not confirmed the alarm output command. Check the alarm controller immediately.';
    elements.alarmControlNote.textContent = 'Requires controller attention';
  } else if (active) {
    elements.alarmStatusText.textContent = 'Alarm is ON';
    elements.alarmDescription.textContent = 'The alarm output has been manually commanded ON.';
    elements.alarmControlNote.textContent = 'Manual control active';
  } else {
    elements.alarmStatusText.textContent = 'Alarm is OFF';
    elements.alarmDescription.textContent = 'The alarm output is currently disabled.';
    elements.alarmControlNote.textContent = 'Manual control';
  }
}

function renderConnection(snapshot) {
  const offline = !snapshot.connected || snapshot.status === 'offline';
  const stale = Boolean(snapshot.stale);
  const controllerState = snapshot.hardware?.controller ?? 'unknown';
  const controllerOnline = ['online', 'connected'].includes(String(controllerState).toLowerCase());
  elements.connectionIndicator.classList.toggle('is-offline', offline);
  elements.connectionIndicator.classList.toggle('is-stale', !offline && stale);
  elements.connectionLabel.textContent = offline ? 'Disconnected' : stale ? 'Stale data' : 'Connected';
  elements.sidebarDeviceDot.style.background = offline ? '#6b7280' : stale ? '#d97706' : '#16a34a';
  elements.sidebarDeviceLabel.textContent = offline ? 'Sensor offline' : stale ? 'Data is stale' : 'Sensor online';
  elements.sensorHealth.textContent = offline ? 'Offline' : 'Online';
  elements.sensorHealth.className = `health-tag ${offline ? 'health-offline' : 'health-good'}`;
  elements.controllerHealth.textContent = controllerOnline ? 'Online' : controllerState === 'offline' ? 'Offline' : 'Unknown';
  elements.controllerHealth.className = `health-tag ${controllerOnline ? 'health-good' : controllerState === 'offline' ? 'health-offline' : 'health-warning'}`;
  const connectionState = snapshot.hardware?.connection ?? (offline ? 'lost' : 'stable');
  elements.connectionHealth.textContent = offline ? 'Lost' : stale ? 'Stale' : connectionState === 'stable' ? 'Stable' : 'Connected';
  elements.connectionHealth.className = `health-tag ${offline ? 'health-offline' : stale ? 'health-warning' : 'health-good'}`;
  elements.healthSummary.textContent = offline || controllerState === 'offline' ? 'Connection needs attention' : stale ? 'Awaiting fresh sample' : !controllerOnline ? 'Controller status unavailable' : 'All systems operational';
  elements.healthSummary.style.color = offline || controllerState === 'offline' ? '#6b7280' : stale || !controllerOnline ? '#a76a17' : '#16a34a';
}

function createEventRow(event, compact = false) {
  const row = document.createElement('div');
  row.className = 'event-row';
  const icon = document.createElement('span');
  icon.className = `event-icon ${eventTone(event)}`;
  icon.textContent = eventGlyph(event);
  icon.setAttribute('aria-hidden', 'true');

  const copy = document.createElement('div');
  copy.className = 'event-copy';
  const title = document.createElement('strong');
  title.textContent = event.title ?? 'System event';
  const description = document.createElement('span');
  description.textContent = event.description ?? '';
  copy.append(title);
  if (!compact || event.description) copy.append(description);

  const time = document.createElement('time');
  time.className = 'event-time';
  const timestamp = toTimestamp(event.timestamp);
  if (timestamp !== null) {
    time.dateTime = new Date(timestamp).toISOString();
    time.textContent = compact ? formatRelativeTime(timestamp) : formatTimestamp(timestamp, { withSeconds: true });
  } else {
    time.textContent = 'Time unavailable';
  }
  row.append(icon, copy, time);
  return row;
}

function eventTone(event) {
  if (String(event.type).includes('danger')) return 'danger';
  if (String(event.type).includes('normal')) return 'normal';
  if (String(event.type).includes('warning') || event.category === 'safety') return 'safety';
  return '';
}

function eventGlyph(event) {
  if (String(event.type).includes('danger')) return '!';
  if (String(event.type).includes('warning') || event.category === 'safety') return '!';
  if (String(event.type).includes('normal')) return '✓';
  if (String(event.type).includes('alarm')) return 'A';
  return 'i';
}

function renderEvents(snapshot) {
  const events = Array.isArray(snapshot.allEvents) ? snapshot.allEvents : (snapshot.events ?? []);
  elements.eventCount.textContent = String(events.length);
  elements.notificationDot.hidden = !events.some((event) => String(event.type).includes('danger') || String(event.type).includes('warning'));
  elements.recentEvents.replaceChildren();
  if (!events.length) {
    elements.recentEvents.innerHTML = '<div class="event-empty">No events have been recorded yet.</div>';
  } else {
    events.slice(0, 3).forEach((event) => elements.recentEvents.append(createEventRow(event, true)));
  }
  renderFullEventList(events);
}

function renderFullEventList(events) {
  const filtered = events.filter((event) => state.eventFilter === 'all' || (state.eventFilter === 'safety' ? event.category === 'safety' : event.category !== 'safety'));
  elements.fullEvents.replaceChildren();
  elements.eventTotal.textContent = `${filtered.length} event${filtered.length === 1 ? '' : 's'}`;
  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'event-empty';
    empty.textContent = events.length ? 'No events match this filter.' : 'No events have been recorded yet.';
    elements.fullEvents.append(empty);
    return;
  }
  filtered.forEach((event) => elements.fullEvents.append(createEventRow(event, false)));
}

async function refreshLiveChart() {
  const requestId = ++state.liveChartRequestId;
  const rangeKey = state.selectedRange;
  const rangeMs = RANGE_MS[rangeKey];
  const firstLoad = !state.liveChartHasRendered;
  elements.liveChartLoading.hidden = !firstLoad;
  elements.liveChartError.hidden = true;
  elements.liveChartEmpty.hidden = true;
  try {
    const points = await Promise.resolve(service.getReadings(rangeKey));
    if (requestId !== state.liveChartRequestId) return;
    elements.liveChartLoading.hidden = true;
    elements.liveChartHasRendered = true;
    const usable = points.filter((point) => point.value !== null && Number.isFinite(Number(point.value)));
    if (!usable.length) {
      elements.liveChartEmpty.hidden = false;
      elements.chartSampleCount.textContent = '0 samples';
      return;
    }
    const now = Date.now();
    const stale = Boolean(!state.snapshot?.connected || (state.snapshot?.readingTimestamp && now - state.snapshot.readingTimestamp > state.snapshot.config.staleAfterMs));
    elements.liveChartFrame.classList.toggle('is-stale', stale);
    elements.chartStaleLabel.hidden = !stale;
    drawGasChart(elements.liveChart, elements.liveChartTooltip, points, state.snapshot?.config ?? {
      maxAdc: APP_CONFIG.adcMax,
      warningThreshold: APP_CONFIG.defaultWarningThreshold,
      dangerThreshold: APP_CONFIG.defaultDangerThreshold,
    }, { rangeMs, showCurrent: true, mode: 'live' });
    elements.chartSampleCount.textContent = `${usable.length} samples · ${rangeKey === '1h' ? 'last hour' : `last ${rangeKey.replace('m', ' min')}`}`;
  } catch (error) {
    if (requestId !== state.liveChartRequestId) return;
    elements.liveChartLoading.hidden = true;
    elements.liveChartEmpty.hidden = true;
    elements.liveChartError.hidden = false;
    elements.chartSampleCount.textContent = 'Readings unavailable';
    console.error('Live chart request failed:', error);
  }
}

function renderSnapshot(snapshot) {
  state.snapshot = snapshot;
  if (snapshot.error && snapshot.error !== state.lastSnapshotError) {
    showToast('Backend connection failed. The dashboard is showing the last known device state.', 'warning');
    state.lastSnapshotError = snapshot.error;
  } else if (!snapshot.error) {
    state.lastSnapshotError = null;
  }
  renderSafetyStatus(snapshot);
  renderAlarm(snapshot);
  renderConnection(snapshot);
  renderEvents(snapshot);
  if (snapshot.status === 'danger') {
    elements.emergencyInstructions.hidden = false;
  }
  if (state.activeView === 'dashboard') refreshLiveChart();
  if (!elements.warningInput.value) fillSettings(snapshot.config);
  if (APP_CONFIG.dataSource === 'api') {
    elements.demoPanel.hidden = true;
    $('.demo-pill').textContent = 'LIVE API';
  }
  if (snapshot.demoState) {
    $$('[data-demo-state]').forEach((button) => button.classList.toggle('is-selected', button.dataset.demoState === snapshot.demoState));
  }
}

function fillSettings(config) {
  elements.warningInput.value = String(config.warningThreshold);
  elements.dangerInput.value = String(config.dangerThreshold);
  elements.staleInput.value = String(Math.round(config.staleAfterMs / 1_000));
}

function setupAnalyticsDate() {
  const today = dateKey(new Date());
  elements.analyticsDate.max = today;
  elements.analyticsDate.value = state.analyticsDate;
  $('#date-next').disabled = state.analyticsDate >= today;
  $('#date-next').style.opacity = state.analyticsDate >= today ? '.45' : '1';
}

async function loadAnalytics() {
  const requestId = ++state.analyticsRequestId;
  const date = state.analyticsDate;
  elements.analyticsChartLoading.hidden = false;
  elements.analyticsChartEmpty.hidden = true;
  elements.analyticsChartError.hidden = true;
  elements.analyticsDate.value = date;
  elements.analyticsChartTitle.textContent = `Readings for ${formatDate(date, { withYear: true })}`;
  elements.analyticsDateBadge.textContent = date === dateKey(new Date()) ? 'TODAY' : 'SELECTED DAY';
  elements.analyticsEventDate.textContent = formatDate(date, { withYear: true });
  setupAnalyticsDate();
  try {
    const data = await service.getDailyReadings(date);
    if (requestId !== state.analyticsRequestId) return;
    state.analyticsData = data;
    elements.analyticsChartLoading.hidden = true;
    const points = Array.isArray(data.points) ? data.points : [];
    const validPoints = points.filter((point) => point.value !== null && Number.isFinite(Number(point.value)));
    if (!validPoints.length) {
      elements.analyticsAverage.textContent = '—';
      elements.analyticsMaximum.textContent = '—';
      elements.analyticsCrossings.textContent = '—';
      elements.analyticsSampleCount.textContent = '0 samples';
      elements.analyticsChartEmpty.hidden = false;
      elements.analyticsEvents.replaceChildren();
      const empty = document.createElement('div');
      empty.className = 'event-empty';
      empty.textContent = 'No events for this date.';
      elements.analyticsEvents.append(empty);
      return;
    }

    const values = validPoints.map((point) => Number(point.value));
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const maximum = Math.max(...values);
    const warningThreshold = state.snapshot?.config.warningThreshold ?? APP_CONFIG.defaultWarningThreshold;
    let crossings = 0;
    let previousValue = null;
    for (const point of points) {
      if (point.value === null || !Number.isFinite(Number(point.value))) { previousValue = null; continue; }
      const value = Number(point.value);
      if (previousValue !== null && previousValue < warningThreshold && value >= warningThreshold) crossings += 1;
      previousValue = value;
    }
    elements.analyticsAverage.textContent = average.toFixed(1);
    elements.analyticsMaximum.textContent = String(Math.round(maximum));
    elements.analyticsCrossings.textContent = String(crossings);
    elements.analyticsSampleCount.textContent = `${validPoints.length} samples · ${points.length - validPoints.length} missing`;

    const dayStart = new Date(`${date}T00:00:00`).getTime();
    drawGasChart(elements.analyticsChart, elements.analyticsTooltip, points, state.snapshot?.config ?? {
      maxAdc: APP_CONFIG.adcMax,
      warningThreshold: APP_CONFIG.defaultWarningThreshold,
      dangerThreshold: APP_CONFIG.defaultDangerThreshold,
    }, { mode: 'analytics', startTime: dayStart, endTime: dayStart + 86_400_000, rangeMs: 86_400_000 });
    renderAnalyticsEvents(data.events ?? []);
  } catch (error) {
    if (requestId !== state.analyticsRequestId) return;
    elements.analyticsChartLoading.hidden = true;
    elements.analyticsChartError.hidden = false;
    elements.analyticsSampleCount.textContent = 'Historical data unavailable';
    console.error('Analytics request failed:', error);
  }
}

function renderAnalyticsEvents(events) {
  elements.analyticsEvents.replaceChildren();
  if (!events.length) {
    const empty = document.createElement('div');
    empty.className = 'event-empty';
    empty.textContent = 'No events for this date.';
    elements.analyticsEvents.append(empty);
    return;
  }
  events.forEach((event) => elements.analyticsEvents.append(createEventRow(event, false)));
}

function shiftAnalyticsDate(direction) {
  const date = new Date(`${state.analyticsDate}T12:00:00`);
  date.setDate(date.getDate() + direction);
  const nextDate = dateKey(date);
  if (nextDate > dateKey(new Date())) return;
  state.analyticsDate = nextDate;
  state.analyticsData = null;
  loadAnalytics();
}

function setupNavigation() {
  $$('[data-view]').forEach((button) => {
    button.addEventListener('click', () => setActiveView(button.dataset.view));
  });
  $('#header-events-button').addEventListener('click', () => setActiveView('events'));
  $('#global-alert-dashboard').addEventListener('click', () => setActiveView('dashboard'));
}

function setupRangeControls() {
  $$('.range-button').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedRange = button.dataset.range;
      $$('.range-button').forEach((candidate) => {
        const selected = candidate === button;
        candidate.classList.toggle('is-selected', selected);
        candidate.setAttribute('aria-pressed', String(selected));
      });
      refreshLiveChart();
    });
  });
}

function setupAlarmControl() {
  elements.alarmToggle.addEventListener('click', async () => {
    const nextValue = elements.alarmToggle.getAttribute('aria-checked') !== 'true';
    try {
      await service.setAlarmEnabled(nextValue);
      showToast(nextValue ? 'Alarm output command switched ON.' : 'Alarm output command switched OFF.');
    } catch (error) {
      showToast(error.message, 'warning');
    }
  });
}

function setupSettings() {
  elements.thresholdForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    elements.settingsFeedback.textContent = '';
    elements.settingsFeedback.classList.remove('is-error');
    const nextConfig = {
      warningThreshold: Number(elements.warningInput.value),
      dangerThreshold: Number(elements.dangerInput.value),
      staleAfterMs: Number(elements.staleInput.value) * 1_000,
    };
    try {
      await service.updateConfig(nextConfig);
      elements.settingsFeedback.textContent = 'Configuration saved.';
      showToast('Detection thresholds updated.');
    } catch (error) {
      elements.settingsFeedback.textContent = error.message;
      elements.settingsFeedback.classList.add('is-error');
    }
  });

  $$('[data-demo-state]').forEach((button) => {
    button.addEventListener('click', () => {
      if (typeof service.setDemoState !== 'function') return;
      service.setDemoState(button.dataset.demoState);
      showToast(`Demo sensor state set to ${button.dataset.demoState}.`);
    });
  });
}

function setupAnalytics() {
  elements.analyticsDate.addEventListener('change', () => {
    const nextDate = elements.analyticsDate.value;
    if (!nextDate) return;
    if (nextDate > dateKey(new Date())) {
      elements.analyticsDate.value = state.analyticsDate;
      return;
    }
    state.analyticsDate = nextDate;
    state.analyticsData = null;
    loadAnalytics();
  });
  $('#date-previous').addEventListener('click', () => shiftAnalyticsDate(-1));
  $('#date-next').addEventListener('click', () => shiftAnalyticsDate(1));
  $('#analytics-chart-retry').addEventListener('click', loadAnalytics);
}

function setupEvents() {
  $$('[data-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      state.eventFilter = button.dataset.filter;
      $$('[data-filter]').forEach((candidate) => {
        const selected = candidate === button;
        candidate.classList.toggle('is-selected', selected);
        candidate.setAttribute('aria-pressed', String(selected));
      });
      renderFullEventList(state.snapshot?.allEvents ?? []);
    });
  });
  $('#refresh-events').addEventListener('click', async () => {
    try {
      await service.retry();
      showToast('Event log refreshed.');
    } catch (error) {
      showToast(`Could not refresh: ${error.message}`, 'warning');
    }
  });
}

function setupChartInteractions() {
  bindChartTooltip(elements.liveChart, elements.liveChartTooltip);
  bindChartTooltip(elements.analyticsChart, elements.analyticsTooltip);
  $('#live-chart-retry').addEventListener('click', async () => {
    try {
      await service.retry();
      await refreshLiveChart();
    } catch (error) {
      showToast(`Could not load readings: ${error.message}`, 'warning');
    }
  });
  globalThis.addEventListener('resize', () => {
    if (state.activeView === 'dashboard') refreshLiveChart();
    if (state.activeView === 'analytics' && state.analyticsData?.points?.length) {
      const date = state.analyticsDate;
      const start = new Date(`${date}T00:00:00`).getTime();
      drawGasChart(elements.analyticsChart, elements.analyticsTooltip, state.analyticsData.points, state.snapshot?.config ?? {
        maxAdc: 255, warningThreshold: 150, dangerThreshold: 200,
      }, { mode: 'analytics', startTime: start, endTime: start + 86_400_000, rangeMs: 86_400_000 });
    }
  });
}

function startClock() {
  const renderClock = () => {
    elements.topbarDate.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());
    if (state.snapshot?.readingTimestamp) elements.lastUpdated.textContent = formatRelativeTime(state.snapshot.readingTimestamp);
    if (state.snapshot && state.activeView === 'dashboard') {
      const stale = Boolean(!state.snapshot.connected || Date.now() - state.snapshot.readingTimestamp > state.snapshot.config.staleAfterMs);
      elements.liveChartFrame.classList.toggle('is-stale', stale);
      elements.chartStaleLabel.hidden = !stale;
      if (stale !== Boolean(state.snapshot.stale)) {
        elements.connectionIndicator.classList.toggle('is-stale', stale && state.snapshot.connected);
        elements.connectionLabel.textContent = !state.snapshot.connected ? 'Disconnected' : stale ? 'Stale data' : 'Connected';
      }
    }
  };
  renderClock();
  globalThis.setInterval(renderClock, 1_000);
}

function bootstrap() {
  setupNavigation();
  setupRangeControls();
  setupAlarmControl();
  setupSettings();
  setupAnalytics();
  setupEvents();
  setupChartInteractions();
  setupAnalyticsDate();
  startClock();
  service.subscribe(renderSnapshot);
  globalThis.addEventListener('beforeunload', () => service.destroy(), { once: true });
}

bootstrap();
