"""Sync each new mock CSV row to Firebase and send alarm notifications."""

import csv
import time
from collections import deque
from pathlib import Path

import firebase_admin
from firebase_admin import credentials, db, messaging

BASE_DIR = Path(__file__).parent
DATA_FILE = BASE_DIR / "mock_sensor_readings.csv"
SERVICE_ACCOUNT_FILE = BASE_DIR / "service-account.json"
LEGACY_SERVICE_ACCOUNT_FILE = BASE_DIR / "fcm-rpi-e9364-firebase-adminsdk-fbsvc-70447e3ec8.json.json"
DATABASE_URL = "https://fcm-rpi-e9364-default-rtdb.asia-southeast1.firebasedatabase.app"
WARNING_THRESHOLD = 150
CRITICAL_THRESHOLD = 190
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
    status = row.get("alarm_status") or (
        "critical"
        if value >= CRITICAL_THRESHOLD
        else "warning"
        if value >= WARNING_THRESHOLD
        else "normal"
    )
    return {
        "adc_value": value,
        "voltage": float(row.get("V_out", 0)),
        "sensor_resistance": float(row.get("Estimated R_s", 0)),
        "alarm_status": status,
        "timestamp": row.get("timestamp"),
        "warning_threshold": WARNING_THRESHOLD,
        "critical_threshold": CRITICAL_THRESHOLD,
    }


def send_alert(state: dict) -> None:
    critical = state["alarm_status"] == "critical"
    messaging.send(
        messaging.Message(
            notification=messaging.Notification(
                title="CRITICAL GAS ALARM" if critical else "Gas warning",
                body=f"{'Critical' if critical else 'Elevated'} gas level: {state['adc_value']}",
            ),
            android=messaging.AndroidConfig(
                priority="high",
                notification=messaging.AndroidNotification(
                    channel_id="gas_alerts_urgent_v2"
                    if critical
                    else "gas_alerts_warning",
                    default_sound=True,
                ),
            ),
            topic="sensor_alerts",
        )
    )


def main() -> None:
    credential_file = SERVICE_ACCOUNT_FILE
    if not credential_file.exists() and LEGACY_SERVICE_ACCOUNT_FILE.exists():
        credential_file = LEGACY_SERVICE_ACCOUNT_FILE
    if not credential_file.exists():
        raise FileNotFoundError(
            f"Put a local service-account file at {SERVICE_ACCOUNT_FILE}; never commit it."
        )
    firebase_admin.initialize_app(
        credentials.Certificate(str(credential_file)),
        {"databaseURL": DATABASE_URL},
    )
    latest_ref = db.reference("gas_monitor")
    history_ref = db.reference("sensor_logs")
    last_row_key = None
    last_status = "normal"
    last_alert_at = 0.0

    while True:
        row = read_latest()
        if row is not None:
            row_key = tuple(sorted(row.items()))
            if row_key != last_row_key:
                state = to_state(row)
                latest_ref.set(state)
                history_ref.push().set(state)
                last_row_key = row_key
                now = time.monotonic()
                status = state["alarm_status"]
                status_changed_to_alarm = (
                    status in {"warning", "critical"} and status != last_status
                )
                if status in {"warning", "critical"} and (
                    status_changed_to_alarm
                    or now - last_alert_at >= ALERT_COOLDOWN_SECONDS
                ):
                    send_alert(state)
                    last_alert_at = now
                last_status = status
        time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
