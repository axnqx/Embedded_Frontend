from gpiozero import DigitalInputDevice,OutputDevice,LED
from time import sleep

sensor = DigitalInputDevice(22, pull_up=False)
buzzer = OutputDevice(17)
led = LED(2)


print("Started...")


while True:
    print("Gas detected:", sensor.is_active,)
    print("sensor val", sensor.value, sensor.active_time)
    if sensor.value == 1:
        buzzer.on()
        led.on()
    else:
        buzzer.off()
        led.off()

    sleep(1)

buzzer.close()
