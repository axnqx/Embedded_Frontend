import csv
import time
from datetime import datetime
from pathlib import Path

import smbus2
from gpiozero import Buzzer, OutputDevice

# Hardware configuration (uses GPIO4 for buzzer so GPIO2/GPIO3 stay free for I2C)
BUZZER_PIN = 17
FAN_PIN = 23

WARNING_THRESHOLD = 150
CRITICAL_THRESHOLD = 190

# MQ-2 voltage-divider parameters (typical module RL is 10 kOhm)
RL_OHMS = 10000
V_REF = 5  # ADC reference voltage (use 3.3 or level-shift I2C if powered at 5V)
VC = 5

# PCF8591 I2C settings
I2C_BUS = 1
ADDRESS = 0x48
AIN0, AIN1, AIN2, AIN3 = 0x40, 0x41, 0x42, 0x43
AIN = AIN0

SAMPLE_INTERVAL_SEC = 1
Out_File = Path(__file__).parent / "sensor_readings.csv"


def read_pcf8591(bus: smbus2.SMBus, control_byte: int) -> int:
    """Select channel and discard the stale first conversion byte."""
    bus.write_byte(ADDRESS, control_byte)
    time.sleep(0.01)
    bus.read_byte(ADDRESS)  # Dummy read: flushes previous conversion
    return bus.read_byte(ADDRESS)


def main() -> None:
    buzzer = Buzzer(BUZZER_PIN)
    relay = OutputDevice(FAN_PIN, active_high=False, initial_value=False)
    bus = smbus2.SMBus(I2C_BUS)

    try:
        Out_File.parent.mkdir(parents=True, exist_ok=True)
        with Out_File.open("a", newline="", buffering=1, encoding="utf-8") as f:
            writer = csv.writer(f)
            if Out_File.stat().st_size == 0:
                writer.writerow(
                    ["timestamp", "ADC_val", "V_out", "Estimated R_s", "alarm_status"]
                )

            print(f"Logging real ADC readings to {Out_File} ...")
            last_alarm_status = "normal"
            while True:
                value = read_pcf8591(bus, AIN)  # 8-bit ADC reading (0-255)
                # conversion of the value to ppm referance voltage is 5V
                V_out = (value / 255.0) * V_REF
                timestamp = datetime.now().isoformat(timespec="seconds")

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

                if 0 < V_out <= VC:
                    # sensor resistance calculation..........
                    R_s = RL_OHMS * ((VC / V_out) - 1)

                    print(f"ADC: {value:3d} | Vout: {V_out:.3f} V | Rs: {R_s:.0f} ohms")
                    writer.writerow(
                        [timestamp, value, round(V_out, 3), round(R_s), alarm_status]
                    )
                else:
                    print(f"ADC: {value:3d} | Vout: {V_out:.3f} V | can't calculate Rs")

                if alarm_status in {"warning", "critical"}:
                    # not the direct ADC value needed calculated value ig but ADC value also works...
                    print("Gas threshold detected")
                    buzzer.on()
                    relay.on()
                else:
                    buzzer.off()
                    relay.off()

                time.sleep(SAMPLE_INTERVAL_SEC)
    except KeyboardInterrupt:
        print("\nLogging stopped.")
    finally:
        buzzer.off()
        relay.off()
        buzzer.close()
        relay.close()
        bus.close()


if __name__ == "__main__":
    main()
