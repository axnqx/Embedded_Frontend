"""Hardware-free mock ADC simulator for testing the backend API without a Raspberry Pi."""

import argparse
import csv
import math
import os
import random
import time
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_OUTPUT_FILE = Path(__file__).resolve().parent / "gas_readings.csv"
ALARM_THRESHOLD = 150


def generate_reading(step: int) -> int:
    """Generate realistic MQ-2 8-bit ADC values (baseline ~135 with occasional spikes >= 150)."""
    baseline = 136 + int(4 * math.sin(step / 8.0)) + random.randint(-2, 2)
    # Every ~30 steps, simulate a temporary gas spike for ~8 steps
    if 22 <= (step % 30) <= 29:
        spike = 22 - abs((step % 30) - 25) * 4
        return max(0, min(255, baseline + spike + random.randint(-2, 3)))
    return max(0, min(255, baseline))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Simulate PCF8591 MQ-2 gas readings into CSV."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(os.getenv("GAS_DATA_FILE", DEFAULT_OUTPUT_FILE)),
        help="CSV output path (defaults to test/gas_readings.csv)",
    )
    parser.add_argument(
        "--interval", type=float, default=0.5, help="Seconds between samples"
    )
    parser.add_argument(
        "--count", type=int, default=0, help="Samples to emit (0 = infinite)"
    )
    parser.add_argument(
        "--reset", action="store_true", help="Truncate CSV before writing"
    )
    args = parser.parse_args()

    args.output.parent.mkdir(parents=True, exist_ok=True)
    mode = "w" if args.reset else "a"

    print(
        f"Writing mock MQ-2 readings to {args.output} every {args.interval}s (Ctrl+C to stop)..."
    )
    step = 0
    try:
        with args.output.open(mode, newline="", buffering=1, encoding="utf-8") as f:
            writer = csv.writer(f)
            if args.reset or args.output.stat().st_size == 0:
                writer.writerow(["timestamp", "value"])

            while args.count == 0 or step < args.count:
                value = generate_reading(step)
                timestamp = datetime.now(timezone.utc).isoformat()
                writer.writerow([timestamp, value])

                alarm = " [ALARM]" if value >= ALARM_THRESHOLD else ""
                print(f"[{timestamp}] MOCK ADC: {value:3d}{alarm}")

                step += 1
                time.sleep(args.interval)
    except KeyboardInterrupt:
        print("\nMock simulation stopped.")


if __name__ == "__main__":
    main()
