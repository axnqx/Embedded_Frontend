from gpiozero import LED
from signal import pause
import time

leds=[ LED(2), LED(3), LED(4), LED(17), LED(27), LED(22) ]
print(leds)

for k in range(10):
	for i in leds:
		i.on()
		time.sleep(0.2)
		i.off()
		time.sleep(0.2)
