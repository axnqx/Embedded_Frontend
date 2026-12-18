import csv
import smbus2
import time

from gpiozero import Buzzer

BUZZER = Buzzer(4)
ALARM_THRESHOLD = 150

RL_OHMS = 10000
V_REF = 5  # connected to 5V
VC = 5

ADDRESS = 0x48
AIN0, AIN1, AIN2, AIN3 = 0x40, 0x41, 0x42, 0x43

AIN = AIN0

bus = smbus2.SMBus(1)

while True:
    bus.write_byte(ADDRESS, AIN)
    time.sleep(0.5)
    value = bus.read_byte(ADDRESS)  # this is the analogue value form 0-255

    # conversion of the value to ppm referance voltage is 5V
    v_out = (value / 255.0) * V_REF

    # Applies only to the common MQ-2 voltage-divider circuit
    if 0 < v_out < VC:
        # sensor resistance calculation..........
        r_s = RL_OHMS * ((VC / v_out) - 1)
        #

        print(f"ADC: {value}, Vout: {v_out:.3f} V, estimated R_s: {r_s:.0f} ohms")
    else:
        print(f"ADC: {value}, Vout: {v_out:.3f} V; cannot calculate Rs")

    if value >= ALARM_THRESHOLD:
        # not the direct ADC value needed calculated value ig but ADC value also works...
        print(f"Gas threshold detected")
        BUZZER.on()
    else:
        BUZZER.off()

    time.sleep(0.5)
