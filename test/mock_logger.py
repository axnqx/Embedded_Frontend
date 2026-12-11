import csv
import math
import random
import time
from datetime import datetime
from pathlib import Path

# Hardware configuration (uses GPIO4 for buzzer so GPIO2/GPIO3 stay free for I2C)
ALARM_THRESHOLD = 150

# MQ-2 voltage-divider parameters (typical module RL is 10 kOhm)
RL_OHMS = 10000
V_REF = 5  # ADC reference voltage (use 3.3 or level-shift I2C if powered at 5V)
VC = 5

SAMPLE_INTERVAL_SEC = 1
Out_File = Path(__file__).parent / "mock_sensor_readings.csv"


def generate_reading(step: int) -> int:
    """Generate realistic MQ-2 8-bit ADC values (baseline ~135 with occasional spikes >= 150)."""
    baseline = 136 + int(4 * math.sin(step / 8.0)) + random.randint(-2, 2)
    # Every ~30 steps, simulate a temporary gas spike for ~8 steps
    if 22 <= (step % 30) <= 29:
        spike = 22 - abs((step % 30) - 25) * 4
        return max(0, min(255, baseline + spike + random.randint(-2, 3)))
    return max(0, min(255, baseline))


def main() -> None:
    Out_File.parent.mkdir(parents=True, exist_ok=True)
    with Out_File.open("a", newline="", buffering=1, encoding="utf-8") as f:
        writer = csv.writer(f)
        if Out_File.stat().st_size == 0:
            writer.writerow(
                ["timestamp", "ADC_val", "V_out", "Estimated R_s", "alarm_active"]
            )

        print(f"Logging Mock ADC readings to {Out_File} ...")
        step = 0
        while True:
            value = generate_reading(step)
            # conversion of the value to ppm referance voltage is 5V
            V_out = (value / 255.0) * V_REF
            timestamp = datetime.now().isoformat(timespec="seconds")

            alarm_active = value >= ALARM_THRESHOLD

            if 0 < V_out <= VC:
                # sensor resistance calculation..........
                R_s = RL_OHMS * ((VC / V_out) - 1)

                print(f"ADC: {value:3d} | Vout: {V_out:.3f} V | Rs: {R_s:.0f} ohms")
                writer.writerow(
                    [timestamp, value, round(V_out, 3), round(R_s), alarm_active]
                )
            else:
                print(f"ADC: {value:3d} | Vout: {V_out:.3f} V | can't calculate Rs")

            if value >= ALARM_THRESHOLD:
                # not the direct ADC value needed calculated value ig but ADC value also works...
                print("Gas threshold detected")

            step += 1
            time.sleep(SAMPLE_INTERVAL_SEC)


if __name__ == "__main__":
    main()
