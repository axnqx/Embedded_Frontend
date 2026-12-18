import csv
import os
from collections import deque
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse

# Use GAS_DATA_FILE if provided (e.g. by Makefile), otherwise backend/sensor_readings.csv
DATA_FILE = Path(
    os.getenv("GAS_DATA_FILE", Path(__file__).parent / "sensor_readings.csv")
)
ALARM_THRESHOLD = int(os.getenv("ALARM_THRESHOLD", "150"))

app = FastAPI(title="MQ-2 Gas Sensor API")

# Allow browser pages on another port (like frontend on :5500) to fetch from :8000
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def normalize(row):
    value = float(row.get("ADC_val", row.get("value", 0)) or 0)
    alarm_status = row.get("alarm_status")
    if alarm_status not in {"normal", "warning", "critical", "recovered"}:
        alarm = row.get("alarm_active")
        alarm_status = (
            (
                "warning"
                if str(alarm).lower() in {"true", "1", "yes", "on"}
                else "warning"
                if value >= ALARM_THRESHOLD
                else "normal"
            )
            if alarm is not None
            else ("warning" if value >= ALARM_THRESHOLD else "normal")
        )
    return {
        "timestamp": row.get("timestamp"),
        "adc_value": int(value) if value.is_integer() else value,
        "voltage": float(row.get("V_out", row.get("v_out", 0)) or 0),
        "sensor_resistance": float(
            row.get("Estimated R_s", row.get("estimated_rs", 0)) or 0
        ),
        "alarm_status": alarm_status,
        "alarm_active": alarm_status in {"warning", "critical"},
        "threshold": ALARM_THRESHOLD,
    }


def latest_state():
    rows = read_readings(1)
    if not rows:
        raise HTTPException(status_code=404, detail="No readings recorded yet")
    return normalize(rows[0])


def read_readings(limit: int) -> list[dict[str, str]]:
    """Read the last `limit` rows from the CSV file."""
    if not DATA_FILE.exists():
        raise HTTPException(
            status_code=404, detail=f"Readings file not found: {DATA_FILE}"
        )

    with DATA_FILE.open("r", encoding="utf-8", errors="ignore") as f:
        # deque(..., maxlen=limit) keeps only the last `limit` rows in memory
        return list(deque(csv.DictReader(f), maxlen=limit))


@app.get("/health")
def health():
    return {
        "status": "ok",
        "data_file": str(DATA_FILE),
        "exists": DATA_FILE.exists(),
    }


@app.get("/readings")
def readings(limit: int = Query(default=100, ge=1, le=1000)):
    return {"readings": [normalize(row) for row in read_readings(limit)]}


@app.get("/latest")
def latest():
    return latest_state()


@app.get("/dashboard", response_class=HTMLResponse)
def dashboard():
    return """
    <!doctype html>
    <html>
      <head><title>Gas sensor readings</title></head>
      <body>
        <h1>Gas sensor readings</h1>
        <p id="status">Loading…</p>
        <table border="1">
          <thead><tr><th>Timestamp</th><th>ADC Value</th></tr></thead>
          <tbody id="rows"></tbody>
        </table>

        <script>
          async function refresh() {
            const status = document.getElementById("status");
            try {
              const response = await fetch("/readings?limit=20");
              if (!response.ok) throw new Error("HTTP " + response.status);

              const data = await response.json();
              const tbody = document.getElementById("rows");
              tbody.replaceChildren();

              for (const reading of data.readings) {
                const tr = document.createElement("tr");
                const timestamp = document.createElement("td");
                const value = document.createElement("td");

                timestamp.textContent = reading.timestamp;
                value.textContent = reading.ADC_val ?? reading.value ?? "";
                tr.append(timestamp, value);
                tbody.appendChild(tr);
              }

              status.textContent = "Updated: " + new Date().toLocaleTimeString();
            } catch (error) {
              status.textContent = "Could not load readings: " + error.message;
            }
          }

          refresh();
          setInterval(refresh, 1000);
        </script>
      </body>
    </html>
    """
