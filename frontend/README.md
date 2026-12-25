# SafeSense — Gas Leakage Monitoring Frontend

A responsive gas-monitoring dashboard prototype built with **HTML, CSS, and vanilla JavaScript**. It uses ES modules and has no frontend framework or charting-library dependency.

> **Safety notice:** This is a UI prototype. Its simulated readings, alarm command state, and example thresholds must not be used to detect gas or protect people. A real deployment needs an appropriately certified sensor and alarm circuit, fail-safe firmware, validated thresholds, independent alarm hardware, and end-to-end testing.

## Features

- **Dashboard:** current ADC reading, Normal / Warning / Danger / Sensor Offline states, threshold comparison, alarm state display, and live chart.
- **Chart:** fixed 0–255 ADC Y-axis, Warning and Danger reference lines, current sample marker, threshold-crossing markers, local-time labels, hover/tap tooltips, 1 min / 5 min / 30 min / 1 hour ranges, stale-data treatment, and separate loading / empty / error states.
- **Emergency treatment:** prominent danger banner, forced alarm command ON while in Danger, and immediate safety instructions.
- **Analytics:** date selector, daily average / maximum / threshold-crossing count, 24-hour chart, explicit missing-data bands, and per-day event list. Alarm duration is omitted because the prototype has no reliable hardware-confirmed alarm-duration source.
- **Event log:** filterable safety and system events.
- **Settings:** editable thresholds and stale-data timing, with validation.
- **Simulator:** Normal, Warning, Danger, and Sensor Offline modes for testing the UI.
- **Responsive navigation:** persistent sidebar on larger screens and bottom navigation on mobile.

## Run locally

You need a modern browser and a local static server because the project uses JavaScript ES modules.

### Option 1: Python

From the project directory:

```bash
python3 -m http.server 5500
```

Open <http://localhost:5500>.

### Option 2: VS Code

Open the project folder in VS Code and run `index.html` with the Live Server extension.

## Project structure

```text
gas-detection-dashboard/
├── index.html
├── styles.css
├── README.md
└── src/
    ├── app.js
    ├── config.js
    ├── data/
    │   ├── mockGasDataService.js
    │   └── apiGasDataService.js
    └── ui/
        ├── chart.js
        └── formatters.js
```

## Demo controls

1. Open **Settings**.
2. Choose a simulated state: Normal, Warning, Danger, or Sensor Offline.
3. Observe the dashboard banner, reading card, alarm state, graph, and hardware health.
4. Change Warning / Danger thresholds and save. The Warning threshold must be lower than Danger; both must fit the ADC range.
5. Return to **Analytics** and select a date to inspect the generated sample history.

The default thresholds (Warning `150`, Danger `200`) are **example values only**. Tune them for the actual sensor, calibration, environment, and firmware before using live hardware. Values are stored in browser `localStorage` in the mock mode.

## Backend integration

The UI depends on a small service contract. `mockGasDataService.js` implements it for the standalone demo. `apiGasDataService.js` polls the FastAPI endpoints in `backend/server.py` and `test/server.py`.

To switch to the API adapter, update `src/config.js`:

```js
export const APP_CONFIG = Object.freeze({
  dataSource: 'api',
  apiBaseUrl: 'http://localhost:8000',
  apiPollIntervalMs: 1_000,
  // Keep the remaining configuration values from the file.
});
```

The API adapter uses the read-only API:

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/latest` | Latest sensor reading |
| `GET` | `/readings?limit=1000` | Recent readings used by charts and analytics |
| `GET` | `/readings?date=YYYY-MM-DD&timezone_offset=...` | All readings for the selected local date (supported by both servers) |

The frontend maps the backend's `adc_value`, `threshold`, `critical_threshold`, and `alarm_active` fields into its display model. Live ranges are filtered in the browser. Date-specific history is fetched using the `date` query parameter; recent readings without a date remain capped at 1,000. The event log derives safety transitions from recent readings because neither server currently supplies an event endpoint, so its API-mode history is limited to the last 1,000 readings.

Both `backend/server.py` and `test/server.py` support selected-date history. Omitting `date` continues to return at most the latest 1,000 readings.

```json
{
  "timestamp": "2026-11-06T15:16:00",
  "adc_value": 86,
  "alarm_status": "normal",
  "alarm_active": false,
  "threshold": 150,
  "critical_threshold": 190
}
```

The current backend does not expose configuration or alarm-control endpoints, so those actions are unavailable in API mode. They remain available in mock mode.

### Important backend considerations

- The backend's `alarm_active` field describes a reported alarm state, not independent proof that a physical buzzer sounded. Add a separate hardware-feedback field if you have feedback circuitry.
- Enforce danger-state alarm behavior on the device/backend too. A browser toggle is not a safety interlock.
- Apply authentication and authorization to threshold changes and alarm commands before exposing this beyond a local prototype.
- Validate all threshold values server-side and reject invalid or unsafe configurations.
- Consider WebSockets or Server-Sent Events instead of polling for lower-latency telemetry once the API is available. The UI can keep the same normalized snapshot format.
- The example 8-bit ADC scale is 0–255, following the supplied brief's PCF8591 example. Change `maxAdc` and chart assumptions together if your hardware uses a different range.

## Notes on assumptions

- The brief specifies status categories and chart behavior, but it does not provide calibrated threshold values; `150` and `200` are placeholders.
- The sensor is labeled generically because the brief does not specify an exact sensor model.
- The brief lists Dashboard, Analytics, and Settings but describes a fourth top-level destination only implicitly through the event log; this build exposes **Event log** as that fourth destination.
- The brief calls for alarm duration only when reliable event data exists. It is intentionally not displayed by the mock analytics view.
