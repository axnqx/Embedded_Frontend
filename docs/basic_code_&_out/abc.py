import RPi.GPIO as GPIO
import time


LED_PIN1 = 2  
LED_PIN2 = 3   
LED_PIN3 = 4  

GPIO.setmode(GPIO.BCM)

GPIO.setup(LED_PIN1, GPIO.OUT)
GPIO.setup(LED_PIN2, GPIO.OUT)
GPIO.setup(LED_PIN3, GPIO.OUT)

print("Press Ctrl+C to stop")

try:
    while True:
        GPIO.output(LED_PIN1, GPIO.HIGH)  
        GPIO.output(LED_PIN2, GPIO.LOW)   
        GPIO.output(LED_PIN3, GPIO.LOW)   
        time.sleep(0.2)

        GPIO.output(LED_PIN1, GPIO.LOW)
        GPIO.output(LED_PIN2, GPIO.HIGH)
        GPIO.output(LED_PIN3, GPIO.LOW)
        time.sleep(0.2)

        GPIO.output(LED_PIN1, GPIO.LOW)
        GPIO.output(LED_PIN2, GPIO.LOW)
        GPIO.output(LED_PIN3, GPIO.HIGH)
        time.sleep(0.2)

except KeyboardInterrupt:
    print("Stopped by user")

finally:
    GPIO.cleanup()
