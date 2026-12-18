"""Sync each new mock CSV row once and send alarm notifications on transitions."""
import csv
import time
from collections import deque
from pathlib import Path

import firebase_admin
from firebase_admin import credentials, db, messaging

BASE_DIR = Path(__file__).parent
DATA_FILE = BASE_DIR / "mock_sensor_readings.csv"
# Keep this file outside Git. Copy a local service-account key here only for
# testing, or replace this with your own secure credential loading method.
SERVICE_ACCOUNT_FILE = BASE_DIR / "service-account.json"
DATABASE_URL = "https://fcm-rpi-e9364-default-rtdb.asia-southeast1.firebasedatabase.app"
THRESHOLD = 150
POLL_INTERVAL_SECONDS = 1.0
ALERT_COOLDOWN_SECONDS = 60.0


def read_latest() -> dict[str, str] | None:
    if not DATA_FILE.exists():
        return None
    with DATA_FILE.open("r", encoding="utf-8", errors="ignore", newline="") as handle:
        rows = deque(csv.DictReader(handle), maxlen=1)
    return rows[0] if rows else None


def to_state(row: dict[str, str]) -> dict:
    value = int(float(row.get("ADC_val", 0)))
    return {
        "adc_value": value,
        "voltage": float(row.get("V_out", 0)),
        "sensor_resistance": float(row.get("Estimated R_s", 0)),
        "alarm_active": row.get("alarm_active", "").lower() == "true" or value >= THRESHOLD,
        "timestamp": row.get("timestamp"),
        "threshold": THRESHOLD,
    }


def send_alert(state: dict) -> None:
    messaging.send(messaging.Message(
        notification=messaging.Notification(
            title="Gas leak alert",
            body=f"Critical gas level detected: {state['adc_value']}",
        ),
        android=messaging.AndroidConfig(
            priority="high",
            notification=messaging.AndroidNotification(
                channel_id="gas_alerts_urgent_v2",
                default_sound=True,
            ),
        ),
        topic="sensor_alerts",
    ))


def main() -> None:
    if not SERVICE_ACCOUNT_FILE.exists():
        raise FileNotFoundError(
            f"Put a local Firebase service-account file at {SERVICE_ACCOUNT_FILE}; "
            "never commit it."
        )
    firebase_admin.initialize_app(
        credentials.Certificate(str(SERVICE_ACCOUNT_FILE)),
        {"databaseURL": DATABASE_URL},
    )
    latest_ref = db.reference("gas_monitor")
    history_ref = db.reference("sensor_logs")
    last_row_key = None
    last_alarm = False
    last_alert_at = 0.0

    while True:
        row = read_latest()
        if row is not None:
            row_key = tuple(sorted(row.items()))
            if row_key != last_row_key:
                state = to_state(row)
                print(state)
                latest_ref.set(state)
                history_ref.push().set(state)
                last_row_key = row_key

                now = time.monotonic()
                rising_alarm = state["alarm_active"] and not last_alarm
                if state["alarm_active"] and (rising_alarm or now - last_alert_at >= ALERT_COOLDOWN_SECONDS):
                    send_alert(state)
                    last_alert_at = now
                last_alarm = state["alarm_active"]
        time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
