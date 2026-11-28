import csv
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import smbus2
from gpiozero import Buzzer

# Hardware configuration (uses GPIO4 for buzzer so GPIO2/GPIO3 stay free for I2C)
BUZZER_PIN = 4
ALARM_THRESHOLD = 150

# MQ-2 voltage-divider parameters (set RL_OHMS once measured, e.g. 10000)
RL_OHMS = 0
V_REF = 5.0  # ADC reference voltage (use 3.3 or level-shift I2C if powered at 5V)
VC = 5.0

# PCF8591 I2C settings
I2C_BUS = 1
ADDRESS = 0x48
AIN0 = 0x40
AIN1 = 0x41

SAMPLE_INTERVAL_SEC = 0.5
DEFAULT_OUTPUT_FILE = Path(__file__).resolve().parent / "gas_readings.csv"
OUTPUT_FILE = Path(os.getenv("GAS_DATA_FILE", DEFAULT_OUTPUT_FILE))


def read_pcf8591(bus: smbus2.SMBus, control_byte: int) -> int:
    """Select channel and discard the stale first conversion byte."""
    bus.write_byte(ADDRESS, control_byte)
    time.sleep(0.01)
    bus.read_byte(ADDRESS)  # Dummy read: flushes previous conversion
    return bus.read_byte(ADDRESS)


def main() -> None:
    buzzer = Buzzer(BUZZER_PIN)
    bus = smbus2.SMBus(I2C_BUS)

    try:
        OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
        with OUTPUT_FILE.open("a", newline="", buffering=1, encoding="utf-8") as f:
            writer = csv.writer(f)
            if OUTPUT_FILE.stat().st_size == 0:
                writer.writerow(["timestamp", "value"])

            print(f"Logging real ADC readings to {OUTPUT_FILE} (Ctrl+C to stop)...")
            while True:
                value = read_pcf8591(bus, AIN1)
                v_out = (value / 255.0) * V_REF
                timestamp = datetime.now(timezone.utc).isoformat()

                writer.writerow([timestamp, value])

                if RL_OHMS > 0 and 0 < v_out < VC:
                    r_s = RL_OHMS * ((VC / v_out) - 1)
                    print(
                        f"[{timestamp}] ADC: {value:3d} | Vout: {v_out:.3f} V | Rs: {r_s:.0f} ohms"
                    )
                else:
                    print(f"[{timestamp}] ADC: {value:3d} | Vout: {v_out:.3f} V")

                if value >= ALARM_THRESHOLD:
                    print("Gas threshold detected!")
                    buzzer.on()
                else:
                    buzzer.off()

                time.sleep(SAMPLE_INTERVAL_SEC)
    except KeyboardInterrupt:
        print("\nLogging stopped.")
    finally:
        buzzer.off()
        buzzer.close()
        bus.close()


if __name__ == "__main__":
    main()
