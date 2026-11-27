# SafeSense — Gas Leakage Monitoring Frontend

A responsive gas-monitoring dashboard prototype built with **HTML, CSS, and vanilla JavaScript**. It uses ES modules and has no frontend framework or charting-library dependency.

> **Safety notice:** This is a UI prototype. Its simulated readings, alarm command state, and example thresholds must not be used to detect gas or protect people. A real deployment needs an appropriately certified sensor and alarm circuit, fail-safe firmware, validated thresholds, independent alarm hardware, and end-to-end testing.

## Features

- **Dashboard:** current ADC reading, Normal / Warning / Danger / Sensor Offline states, threshold comparison, alarm command control, and live chart.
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

The UI depends on a small service contract. `mockGasDataService.js` implements it for the standalone demo. `apiGasDataService.js` is a REST polling adapter with placeholder endpoints and documented response shapes.

To switch to the API adapter, update `src/config.js`:

```js
export const APP_CONFIG = Object.freeze({
  dataSource: 'api',
  apiBaseUrl: 'http://localhost:3000',
  apiPollIntervalMs: 1_000,
  // Keep the remaining configuration values from the file.
});
```

The API adapter currently expects:

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/gas/status` | Current reading, timestamp, thresholds, connection, alarm command, hardware health |
| `GET` | `/api/v1/gas/readings?range=5m` | Points for a live chart range (`1m`, `5m`, `30m`, `1h`) |
| `GET` | `/api/v1/gas/analytics?date=YYYY-MM-DD` | Full-day points and events |
| `PUT` | `/api/v1/gas/config` | Save thresholds and stale-data timing |
| `PUT` | `/api/v1/gas/alarm` | Set alarm output command: `{ "enabled": true }` |

Expected status payload example:

```json
{
  "reading": 86,
  "timestamp": "2026-11-06T15:16:00.000Z",
  "connected": true,
  "alarmCommanded": false,
  "config": {
    "warningThreshold": 150,
    "dangerThreshold": 200,
    "maxAdc": 255,
    "staleAfterMs": 10000
  },
  "hardware": {
    "sensor": "online",
    "controller": "online",
    "connection": "stable"
  },
  "events": [],
  "samples": []
}
```

Expected reading point shape:

```json
{ "timestamp": "2026-11-06T15:16:00.000Z", "value": 86 }
```

For missing data in analytics, return a point with `value: null`; do **not** send `0`. Zero is a valid sensor reading. Use ISO-8601 timestamps with timezone information or epoch milliseconds consistently.

### Important backend considerations

- The frontend's `alarmCommanded` field describes a command, not proof that a physical buzzer sounded. Add a separate hardware-feedback field if you have feedback circuitry.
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
