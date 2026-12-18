# Embedded_Frontend

A Raspberry Pi gas-monitoring project that combines sensor logging, a FastAPI backend, a browser dashboard, and a Flutter mobile app.

## Components

- `backend/` — Raspberry Pi sensor logger, FastAPI API, and Firebase synchronization.
- `frontend/` — SafeSense browser dashboard built with HTML, CSS, and vanilla JavaScript.
- `app/` — Flutter mobile app that reads monitor data from Firebase Realtime Database.
- `test/` — Hardware-free mock server, sensor logger, and Firebase sync workflow.
- `docs/` — Raspberry Pi, I2C, ADC, GPIO, and sensor setup guides.

## Safety Notice

This project is a development and monitoring prototype. It does not replace certified gas detection equipment or an independently validated safety system. Sensor calibration, thresholds, wiring, and alarm behavior must be tested before any deployment that may affect people or property.

## Prerequisites

- Python 3.13 or newer
- `uv`/`uvx` for the FastAPI commands
- A modern browser
- Raspberry Pi hardware and I2C access only for real sensor logging
- Flutter SDK and Firebase configuration for the mobile app

Install the Python dependencies from `pyproject.toml` with:

```bash
pip install fastapi firebase-admin gpiozero smbus2 uvicorn
```

## Quick Start Without Hardware

From the repository root, run the mock backend, mock sensor logger, and browser dashboard together:

```bash
make run_mock
```

Then open:

- Dashboard: <http://localhost:5500>
- FastAPI server: <http://localhost:8000>
- API documentation: <http://localhost:8000/docs>

To stop the process, press `Ctrl+C`.

## Run with Raspberry Pi Hardware

Start the real API and sensor logger:

```bash
make run_server
make run_logger
```

Run these in separate terminals. To run the server, logger, and browser dashboard together:

```bash
make run_all_local
```

Useful hardware checks:

```bash
make check_i2c
make check_pin_is_i2c_or_not
```

The sensor logger writes readings to `backend/sensor_readings.csv`. The API reads that file by default.

## Firebase (for FCM push notification)

The browser and mobile app can use Firebase-backed sensor state. Firebase setup is required before running the synchronization workflow.

Configure Firebase credentials and the Realtime Database through the project files and environment required by `backend/firebase_sync.py`. Start the mock Firebase workflow with:

```bash
make run_mock_with_firebase
```

For real hardware:

```bash
make run_all_firebase
```

## Backend API (Local DashBoard)

| Endpoint | Description |
|---|---|
| `GET /health` | API and data-file health |
| `GET /latest` | Latest normalized sensor reading |
| `GET /readings?limit=100` | Recent readings |
| `GET /dashboard` | Simple browser status table |

Set `GAS_DATA_FILE` to use a different CSV source and `ALARM_THRESHOLD` to override the default threshold of `150`.

```bash
GAS_DATA_FILE=test/mock_sensor_readings.csv ALARM_THRESHOLD=150 \
  uvx --with fastapi uvicorn test.server:app --host 0.0.0.0 --port 8000
```

## Browser Dashboard

Serve the dashboard directly:

```bash
make run_frontend
```

Open <http://localhost:5500>. See `frontend/README.md` for dashboard features and backend integration details.

## Flutter App

The app uses Firebase Realtime Database and Firebase Messaging.

```bash
cd app
flutter pub get
flutter run
```

Add platform-specific Firebase configuration before running on Android or iOS. The Flutter app documentation is in `app/README.md`.

## Make Targets

Run `make help` for the complete command list, including mock and Raspberry Pi workflows.
