import csv
import os
from collections import deque
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse

DEFAULT_DATA_FILE = Path(__file__).resolve().parent / "gas_readings.csv"
DATA_FILE = Path(os.getenv("GAS_DATA_FILE", DEFAULT_DATA_FILE))

app = FastAPI(title="MQ-2 Gas Sensor API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _read_tail_rows(limit: int) -> list[dict[str, str]]:
    if not DATA_FILE.exists():
        raise HTTPException(
            status_code=404, detail=f"Readings file not found: {DATA_FILE}"
        )

    # Keep only the last 64 KB in memory, even if the file grows large.
    with DATA_FILE.open("rb") as f:
        f.seek(0, 2)
        end = f.tell()
        f.seek(max(0, end - 65536))
        text = f.read().decode("utf-8", errors="ignore")

    lines = text.splitlines()
    # If we started midway through the file, discard the partial first line.
    if end > 65536 and lines:
        lines = lines[1:]

    if not lines:
        return []

    # When tailing mid-file, prepend the CSV header so DictReader maps columns properly.
    if end > 65536 and not lines[0].startswith("timestamp,"):
        with DATA_FILE.open("r", encoding="utf-8", errors="ignore") as f:
            header = f.readline().strip()
        if header:
            lines.insert(0, header)

    return list(deque(csv.DictReader(lines), maxlen=limit))


@app.get("/health")
def health():
    return {
        "status": "ok",
        "data_file": str(DATA_FILE),
        "exists": DATA_FILE.exists(),
    }


@app.get("/readings")
def readings(limit: int = Query(default=100, ge=1, le=1000)):
    return {"readings": _read_tail_rows(limit)}


@app.get("/latest")
def latest():
    rows = _read_tail_rows(1)
    if not rows:
        raise HTTPException(status_code=404, detail="No readings recorded yet")
    return rows[0]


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
          <thead><tr><th>Timestamp</th><th>Value</th></tr></thead>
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
                value.textContent = reading.value;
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
