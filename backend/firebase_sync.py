import csv
import time
from collections import deque
from pathlib import Path

import firebase_admin
from firebase_admin import credentials, db, messaging

BASE_DIR = Path(__file__).parent
SERVICE_ACCOUNT_FILE = BASE_DIR / "fcm-rpi-e9364-firebase-adminsdk-fbsvc-70447e3ec8.json"

# Initialize SDK
cred = credentials.Certificate(str(SERVICE_ACCOUNT_FILE))
firebase_admin.initialize_app(
    cred,
    {
        "databaseURL": "https://fcm-rpi-e9364-default-rtdb.asia-southeast1.firebasedatabase.app"
    },
)

# Threshold configuration
WARNING_THRESHOLD = 150
CRITICAL_THRESHOLD = 190
cooldown_period = 60  # Wait 60 seconds between alerts to prevent spamming
last_alert_time = 0


def send_alert_notification(temp, alarm_status):
    message = messaging.Message(
        notification=messaging.Notification(
            title="🚨 Critical Gas Alarm!"
            if alarm_status == "critical"
            else "⚠️ Gas Warning!",
            body=f"{alarm_status.title()} gas level detected: {temp}!",
        ),
        # Target high priority channel on Android
        android=messaging.AndroidConfig(
            priority="high",
            notification=messaging.AndroidNotification(
                channel_id="gas_alerts_urgent_v2"
                if alarm_status == "critical"
                else "gas_alerts_warning",
                default_sound=True,  # Plays default system alert sound
            ),
        ),
        topic="sensor_alerts",
    )
    response = messaging.send(message)
    print("Notification alert sent:", response)


sensor_ref = db.reference("sensor_logs")


def read_readings(limit: int) -> list[dict[str, str]]:
    """Read the last `limit` rows from the CSV file."""
    DATA_FILE = BASE_DIR / "sensor_readings.csv"
    if not DATA_FILE.exists():
        return []  # Return an empty list and wait

    with DATA_FILE.open("r", encoding="utf-8", errors="ignore") as f:
        return list(deque(csv.DictReader(f), maxlen=limit))


while True:
    # Replace this with your actual sensor reading
    current_data = read_readings(1)
    if not current_data:
        print("Waiting for sensor readings to generate...")
        time.sleep(2)
        continue

    print(current_data)
    current_value = int(current_data[-1]["ADC_val"])

    current_status = current_data[-1].get("alarm_status") or (
        "critical"
        if current_value >= CRITICAL_THRESHOLD
        else "warning"
        if current_value >= WARNING_THRESHOLD
        else "normal"
    )

    sensor_ref.push(
        {
            "adc_value": current_value,
            "v_out": float(current_data[-1]["V_out"]),
            "estimated_rs": float(current_data[-1]["Estimated R_s"]),
            "alarm_status": current_status,
            "timestamp": int(time.time()),
        }
    )

    if (current_status in {"warning", "critical"}) and (
        (time.time() - last_alert_time) > cooldown_period
    ):
        send_alert_notification(current_value, current_status)
        last_alert_time = time.time()

    time.sleep(5)
