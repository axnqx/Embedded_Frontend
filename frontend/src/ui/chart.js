import { formatTime, formatTimestamp } from './formatters.js';

const COLORS = Object.freeze({
  grid: '#e9eef4',
  axis: '#8290a3',
  text: '#526176',
  line: '#2563eb',
  lineFill: 'rgba(37, 99, 235, 0.08)',
  warning: '#d97706',
  danger: '#dc2626',
  gapFill: 'rgba(148, 163, 184, 0.12)',
  gapStroke: 'rgba(100, 116, 139, 0.24)',
});

const chartStates = new WeakMap();

function normalizePoints(points) {
  return points.map((point) => {
    const timestamp = typeof point.timestamp === 'string' ? Date.parse(point.timestamp) : Number(point.timestamp);
    const value = point.value === null ? null : Number(point.value);
    return {
      timestamp,
      value: Number.isFinite(value) ? value : null,
    };
  }).filter((point) => Number.isFinite(point.timestamp)).sort((a, b) => a.timestamp - b.timestamp);
}

export function drawGasChart(canvas, tooltip, rawPoints, config, options = {}) {
  const points = normalizePoints(rawPoints);
  const context = canvas.getContext('2d');
  if (!context) return;

  const rect = canvas.getBoundingClientRect();
  const width = Math.max(320, rect.width || canvas.parentElement.clientWidth || 640);
  const height = Math.max(220, rect.height || 290);
  const pixelRatio = Math.max(1, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);

  const padding = { top: 18, right: 18, bottom: 34, left: 48 };
  const plot = { left: padding.left, top: padding.top, right: width - padding.right, bottom: height - padding.bottom };
  plot.width = Math.max(1, plot.right - plot.left);
  plot.height = Math.max(1, plot.bottom - plot.top);

  const maxAdc = Number(config.maxAdc) || 255;
  const rangeMs = options.rangeMs ?? 300_000;
  const xMin = options.startTime ?? (Date.now() - rangeMs);
  const xMax = options.endTime ?? (Date.now());
  const xSpan = Math.max(1, xMax - xMin);
  const x = (timestamp) => plot.left + ((timestamp - xMin) / xSpan) * plot.width;
  const y = (value) => plot.bottom - (value / maxAdc) * plot.height;

  context.font = '11px "DM Sans", sans-serif';
  context.textBaseline = 'middle';
  context.lineWidth = 1;
  [0, 64, 128, 192, maxAdc].forEach((tick) => {
    const lineY = y(tick);
    context.strokeStyle = COLORS.grid;
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(plot.left, lineY);
    context.lineTo(plot.right, lineY);
    context.stroke();
    context.fillStyle = COLORS.axis;
    context.textAlign = 'right';
    context.fillText(String(tick), plot.left - 10, lineY);
  });

  const thresholdLines = [
    { value: Number(config.warningThreshold), color: COLORS.warning, label: 'WARNING' },
    { value: Number(config.dangerThreshold), color: COLORS.danger, label: 'DANGER' },
  ].filter((item) => Number.isFinite(item.value));
  thresholdLines.forEach((threshold) => {
    const lineY = y(threshold.value);
    context.strokeStyle = threshold.color;
    context.lineWidth = 1.3;
    context.setLineDash([6, 5]);
    context.beginPath();
    context.moveTo(plot.left, lineY);
    context.lineTo(plot.right, lineY);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = threshold.color;
    context.font = '600 9px "DM Sans", sans-serif';
    context.textAlign = 'right';
    context.fillText(`${threshold.label} ${threshold.value}`, plot.right - 2, Math.max(plot.top + 8, lineY - 9));
  });

  // Explicitly shade null samples as missing telemetry rather than drawing them as zero.
  const gapHalfWidth = options.mode === 'analytics' ? 7_500 * 60 : Math.max(1_000, rangeMs / 80);
  points.forEach((point) => {
    if (point.value !== null) return;
    const left = Math.max(plot.left, x(point.timestamp - gapHalfWidth));
    const right = Math.min(plot.right, x(point.timestamp + gapHalfWidth));
    if (right <= left) return;
    context.fillStyle = COLORS.gapFill;
    context.fillRect(left, plot.top, right - left, plot.height);
    context.save();
    context.beginPath();
    context.rect(left, plot.top, right - left, plot.height);
    context.clip();
    context.strokeStyle = COLORS.gapStroke;
    context.lineWidth = 1;
    for (let offset = -plot.height; offset < right - left + plot.height; offset += 9) {
      context.beginPath();
      context.moveTo(left + offset, plot.bottom);
      context.lineTo(left + offset + plot.height, plot.top);
      context.stroke();
    }
    context.restore();
  });

  // Use separate paths so a missing interval never becomes a false zero or a bridged line.
  let currentPath = [];
  const segments = [];
  points.forEach((point) => {
    if (point.value === null || point.timestamp < xMin || point.timestamp > xMax) {
      if (currentPath.length) segments.push(currentPath);
      currentPath = [];
      return;
    }
    currentPath.push(point);
  });
  if (currentPath.length) segments.push(currentPath);

  segments.forEach((segment) => {
    if (!segment.length) return;
    context.beginPath();
    segment.forEach((point, index) => {
      const px = x(point.timestamp);
      const py = y(point.value);
      if (index === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    });
    context.lineWidth = 2.4;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = COLORS.line;
    context.stroke();

    if (segment.length > 1) {
      const first = segment[0];
      const last = segment[segment.length - 1];
      context.lineTo(x(last.timestamp), plot.bottom);
      context.lineTo(x(first.timestamp), plot.bottom);
      context.closePath();
      context.fillStyle = COLORS.lineFill;
      context.fill();
    }
  });

  // Exact crossing markers when a new sample first reaches the warning level.
  let previous = null;
  points.forEach((point) => {
    if (point.value === null) { previous = null; return; }
    if (previous && previous.value < config.warningThreshold && point.value >= config.warningThreshold && point.timestamp >= xMin && point.timestamp <= xMax) {
      const px = x(point.timestamp);
      context.strokeStyle = COLORS.warning;
      context.lineWidth = 1.4;
      context.setLineDash([3, 4]);
      context.beginPath();
      context.moveTo(px, plot.top);
      context.lineTo(px, plot.bottom);
      context.stroke();
      context.setLineDash([]);
      context.beginPath();
      context.arc(px, y(point.value), 4, 0, Math.PI * 2);
      context.fillStyle = COLORS.warning;
      context.fill();
      context.strokeStyle = '#ffffff';
      context.lineWidth = 1.5;
      context.stroke();
    }
    previous = point;
  });

  const visiblePoints = points.filter((point) => point.value !== null && point.timestamp >= xMin && point.timestamp <= xMax);
  if (options.showCurrent && visiblePoints.length) {
    const latest = visiblePoints[visiblePoints.length - 1];
    const px = x(latest.timestamp);
    const py = y(latest.value);
    context.beginPath();
    context.arc(px, py, 8, 0, Math.PI * 2);
    context.fillStyle = 'rgba(37, 99, 235, 0.15)';
    context.fill();
    context.beginPath();
    context.arc(px, py, 4, 0, Math.PI * 2);
    context.fillStyle = COLORS.line;
    context.fill();
    context.strokeStyle = '#ffffff';
    context.lineWidth = 1.5;
    context.stroke();
  }

  const ticks = options.mode === 'analytics'
    ? [0, 6, 12, 18, 24].map((hour) => ({ time: xMin + hour * 3_600_000, label: hour === 24 ? '24:00' : `${String(hour).padStart(2, '0')}:00` }))
    : Array.from({ length: 5 }, (_, index) => {
      const time = xMin + (xSpan * index) / 4;
      return { time, label: formatTime(time, { withSeconds: rangeMs <= 60_000 }) };
    });
  context.font = '11px "DM Sans", sans-serif';
  context.fillStyle = COLORS.axis;
  context.textAlign = 'center';
  ticks.forEach((tick) => {
    const tickX = x(tick.time);
    context.strokeStyle = COLORS.grid;
    context.beginPath();
    context.moveTo(tickX, plot.bottom);
    context.lineTo(tickX, plot.bottom + 4);
    context.stroke();
    context.fillText(tick.label, tickX, height - 13);
  });

  chartStates.set(canvas, { points: visiblePoints, xMin, xMax, plot, width, height, tooltip });
}

export function bindChartTooltip(canvas, tooltip) {
  if (canvas.dataset.tooltipBound === 'true') return;
  canvas.dataset.tooltipBound = 'true';
  canvas.addEventListener('pointermove', (event) => {
    const state = chartStates.get(canvas);
    if (!state || !state.points.length) return;
    const rect = canvas.getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    if (pointerX < state.plot.left || pointerX > state.plot.right) {
      tooltip.hidden = true;
      return;
    }
    const targetTime = state.xMin + ((pointerX - state.plot.left) / state.plot.width) * (state.xMax - state.xMin);
    let nearest = null;
    let distance = Number.POSITIVE_INFINITY;
    for (const point of state.points) {
      const nextDistance = Math.abs(point.timestamp - targetTime);
      if (nextDistance < distance) { nearest = point; distance = nextDistance; }
    }
    if (!nearest) return;
    tooltip.innerHTML = `<strong>${Math.round(nearest.value)} ADC</strong><span>${formatTimestamp(nearest.timestamp, { withSeconds: true })}</span>`;
    tooltip.hidden = false;
    const tooltipWidth = tooltip.offsetWidth || 150;
    const left = Math.min(state.width - tooltipWidth - 8, Math.max(8, pointerX + 14));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(4, event.clientY - rect.top - 54)}px`;
  });
  canvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });
  canvas.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: touch.clientX, clientY: touch.clientY }));
  }, { passive: true });
}
