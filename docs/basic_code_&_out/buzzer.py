from gpiozero import OutputDevice
from time import sleep

buzzer=OutputDevice(17)

for i in range(20):
    buzzer.on()
    sleep(0.5 - i*0.01)
    buzzer.off()
    sleep(0.5 - i*0.01)

buzzer.close()


