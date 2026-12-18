"""A sensor simulator with irregular sampling and sustained gas events."""

import csv
import random
import time
import os
from datetime import datetime, timezone
from pathlib import Path

WARNING_THRESHOLD = 150
CRITICAL_THRESHOLD = 190
RL_OHMS = 10000
V_REF = 5
VC = 5
OUT_FILE = Path(
    os.getenv("MOCK_DATA_FILE", Path(__file__).parent / "mock_sensor_readings.csv")
)


class SensorScenario:
    """Keep an event active for a random duration instead of a short spike."""

    def __init__(self) -> None:
        self.event_until = 0.0
        self.next_event_at = time.monotonic() + random.uniform(15, 45)
        self.peak = 0

    def reading(self, now: float) -> int:
        if now >= self.next_event_at and now >= self.event_until:
            duration = random.uniform(25, 90)
            self.event_until = now + duration
            self.next_event_at = self.event_until + random.uniform(30, 120)
            self.peak = random.randint(165, 230)
            print(
                f"Mock gas event started for about {duration:.0f}s (peak {self.peak})"
            )

        baseline = 135 + random.gauss(0, 2.5)
        if now < self.event_until:
            remaining = self.event_until - now
            # Keep the value above the threshold for most of the event, then
            # taper down so the alarm has a realistic recovery period.
            phase = min(1.0, max(0.0, (self.event_until - remaining) / 12))
            recovery = min(1.0, remaining / 12)
            strength = min(phase, recovery)
            value = baseline + (self.peak - 135) * max(0.7, strength)
        else:
            value = baseline
        return max(0, min(255, round(value)))


def main() -> None:
    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    needs_header = not OUT_FILE.exists() or OUT_FILE.stat().st_size == 0
    with OUT_FILE.open("a", newline="", buffering=1, encoding="utf-8") as handle:
        writer = csv.writer(handle)
        if needs_header:
            writer.writerow(
                ["timestamp", "ADC_val", "V_out", "Estimated R_s", "alarm_status"]
            )

        scenario = SensorScenario()
        last_alarm_status = "normal"
        print(f"Logging mock readings to {OUT_FILE}; samples use random intervals")
        while True:
            value = scenario.reading(time.monotonic())
            voltage = (value / 255.0) * V_REF
            resistance = RL_OHMS * ((VC / voltage) - 1) if 0 < voltage <= VC else 0
            alarm_status = (
                "critical"
                if value >= CRITICAL_THRESHOLD
                else "warning"
                if value >= WARNING_THRESHOLD
                else "recovered"
                if last_alarm_status in {"warning", "critical"}
                else "normal"
            )
            last_alarm_status = (
                alarm_status if alarm_status != "recovered" else "normal"
            )
            timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
            writer.writerow(
                [timestamp, value, round(voltage, 3), round(resistance), alarm_status]
            )
            print(
                f"ADC: {value:3d} | status={alarm_status} | next sample in variable delay"
            )
            time.sleep(random.uniform(0.8, 2.5))


if __name__ == "__main__":
    main()
