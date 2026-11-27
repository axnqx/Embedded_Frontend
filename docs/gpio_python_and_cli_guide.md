# Raspberry Pi Python GPIO & CLI Tools Guide

> [!NOTE]
> This guide builds on [intro to raspberry pi.md](./intro%20to%20raspberry%20pi.md) and documents the Python scripts, hardware pinout, and CLI workflows recorded in [console.log](./console.log).
> For I2C bus debugging and reading an external ADC converter, see [i2c_and_adc_guide.md](./i2c_and_adc_guide.md).

---

## 1. Hardware & Pinout Reference (`pinout`)

The `pinout` command prints an ASCII diagram of your Raspberry Pi board and its 40-pin J8 GPIO header. Running `pinout` in [console.log](./console.log) produced [pinout.txt](./pinout.txt), which identifies this system as:

- **Board:** Raspberry Pi 4 Model B V1.2 (Revision `c03112`)
- **SoC:** `BCM2711`
- **RAM:** 4GB
- **Logic Level:** **3.3V** (GPIO pins are **not 5V tolerant** — never connect 5V directly to a GPIO input pin)

### Key Header Pins Used in This Project

From [pinout.txt](./pinout.txt):

| Physical Pin (J8) | BCM Name | Purpose in Workspace Files |
| ----------------- | -------- | -------------------------- |
| Pin 1 / 17        | `3V3`    | 3.3V power rail (safe logic supply for ADC / sensors) |
| Pin 2 / 4         | `5V`     | 5V power rail |
| Pin 6, 9, 14, 20, 25, 30, 34, 39 | `GND` | Ground |
| Pin 3             | `GPIO2`  | Used as LED in `abc.py`, `ledonly.py`, `lled_dance.py` — **also I2C1 `SDA`!** |
| Pin 5             | `GPIO3`  | Used as LED in `abc.py`, `lled_dance.py` — **also I2C1 `SCL`!** |
| Pin 7             | `GPIO4`  | Used as LED in `abc.py`, `lled_dance.py` |
| Pin 11            | `GPIO17` | Used as LED in `lled_dance.py` and buzzer in `buzzer.py` |
| Pin 13            | `GPIO27` | Used as LED in `lled_dance.py` |
| Pin 15            | `GPIO22` | Used as LED in `lled_dance.py` |

> [!WARNING]
> **Pin Conflict Alert (`GPIO2` and `GPIO3`):** Physical pins 3 (`GPIO2`) and 5 (`GPIO3`) are the primary hardware **I2C1 (`SDA` / `SCL`)** pins. If any script (such as `abc.py`, `ledonly.py`, `lled_dance.py`), an HTTP-triggered endpoint, or a manual command (`pinctrl 2 op dh`) uses `GPIO2`/`GPIO3` as digital GPIO, their alternate function (`ALT0` / `a0`) is overwritten and reset to a general-purpose pin (`op` or `ip` after `GPIO.cleanup()` / device `.close()`). In [console.log](./console.log) (lines 451–488), this caused I2C to break repeatedly after running `uv run gas_sensor\ copy.py --with requests`, requiring `sudo raspi-gpio set 2 a0 pn` before I2C worked again. See [Section 4](#4-cli-gpio-tools-pinctrl-vs-raspi-gpio) and [i2c_and_adc_guide.md](./i2c_and_adc_guide.md#7-troubleshooting-common-i2c-pitfalls) for diagnosis and a permanent fix.

**Official Docs:**

- [Raspberry Pi Hardware — GPIO and the 40-pin Header](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio)
- [Interactive GPIO Pinout (`pinout.xyz`)](https://pinout.xyz/)

---

## 2. Basic Python GPIO Tutorials (Workspace Scripts Explained)

### Tutorial A: Single LED Blink (`gpiozero` — Recommended)

File: [ledonly.py](./ledonly.py)

```python
from gpiozero import LED
from time import sleep

led = LED(2)

led.on()
sleep(2)
led.off()
```

**How it works:**

1. `from gpiozero import LED` imports the high-level device class for an LED (using BCM numbering by default).
2. `LED(2)` configures `GPIO2` (physical pin 3) as a digital output, initially off.
3. `led.on()` drives the pin HIGH (`3.3V`), waits 2 seconds, and `led.off()` drives it LOW (`0V`).

> [!TIP]
> Wire an LED with its longer leg (anode) connected to the GPIO pin through a current-limiting resistor (typically `220 Ω`–`330 Ω`) and its shorter leg (cathode) to `GND`. If you plan to use I2C on `GPIO2`/`GPIO3`, choose a free GPIO pin such as `GPIO17` or `GPIO27` instead of `LED(2)`.

---

### Tutorial B: Multi-LED Chaser with `gpiozero`

File: [lled_dance.py](./lled_dance.py)

```python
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
```

**How it works:**

- Stores six `LED` objects in a Python list (`GPIO2, 3, 4, 17, 27, 22`).
- Loops `10` times (`for k in range(10)`), turning each LED on for `0.2` seconds and off for `0.2` seconds in sequence.
- *(Note: `from signal import pause` is imported at the top of `lled_dance.py` even though it is not called in the loop; `pause()` is normally used when you run non-blocking methods like `led.blink()`.)*

**Cleaner pattern with `gpiozero.LEDBoard`:**
If you want to control multiple LEDs together (including chasing patterns or turning all off at once), `gpiozero` also provides [`LEDBoard`](https://gpiozero.readthedocs.io/en/stable/api_boards.html#ledboard):

```python
from gpiozero import LEDBoard
from time import sleep

leds = LEDBoard(17, 27, 22)  # Avoids GPIO2/3 so I2C stays free

try:
    for _ in range(10):
        for led in leds:
            led.on()
            sleep(0.2)
            led.off()
finally:
    leds.close()
```

---

### Tutorial C: Controlling a Buzzer with `OutputDevice`

File: [buzzer.py](./buzzer.py)

```python
from gpiozero import OutputDevice
from time import sleep

buzzer=OutputDevice(17)

for i in range(20):
    buzzer.on()
    sleep(0.5 - i*0.01)
    buzzer.off()
    sleep(0.5 - i*0.01)

buzzer.close()
```

**How it works:**

- `OutputDevice(17)` (an alias/parent of `DigitalOutputDevice` in `gpiozero`) treats `GPIO17` (physical pin 11) as a generic digital output device — great for active buzzers, relays, or transistor switches.
- Over 20 iterations (`i = 0..19`), the on/off delay shrinks from `0.50 s` down to `0.31 s` (`0.5 - 19 * 0.01`), creating an accelerating beep effect.
- `buzzer.close()` explicitly releases the GPIO pin when finished.

> [!NOTE]
> `gpiozero` also provides a dedicated [`Buzzer`](https://gpiozero.readthedocs.io/en/stable/api_output.html#buzzer) class with `.beep(on_time=..., off_time=..., n=...)` for active buzzers, and [`TonalBuzzer`](https://gpiozero.readthedocs.io/en/stable/api_output.html#tonalbuzzer) for passive (PWM tone) buzzers.

---

### Tutorial D: Legacy `RPi.GPIO` 3-LED Sequence (and Cleanup)

File: [abc.py](./abc.py)

```python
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
```

**What to learn from `abc.py`:**

- **Explicit setup:** Unlike `gpiozero`, `RPi.GPIO` requires `GPIO.setmode(GPIO.BCM)` and `GPIO.setup(pin, GPIO.OUT)` for every pin.
- **Safe exit pattern:** Wrapping the `while True:` loop in `try ... except KeyboardInterrupt: ... finally: GPIO.cleanup()` ensures pins are reset when you press `Ctrl+C`.
- **Legacy caveat:** As noted in [intro to raspberry pi.md](./intro%20to%20raspberry%20pi.md), `RPi.GPIO` is not supported on Raspberry Pi 5 (use `gpiozero` or `rpi-lgpio` instead).

**Official Docs:**

- [Raspberry Pi OS — Use GPIO from Python](https://www.raspberrypi.com/documentation/computers/os.html#use-gpio-from-python)
- [GPIO Zero Documentation](https://gpiozero.readthedocs.io/)
- [GPIO Zero Output Devices API (`LED`, `DigitalOutputDevice`, `Buzzer`)](https://gpiozero.readthedocs.io/en/stable/api_output.html)

---

## 3. Running Python Scripts Safely on Raspberry Pi OS

In [console.log](./console.log), several package installation commands were tried (`pip install fastapi`, `sudo pip3 install smbus2`, `sudo apt install python3-fastapi`, `python3 -m venv .venv`, and `uv`).

Modern Raspberry Pi OS (Debian Bookworm and newer) enforces **PEP 668** (`externally-managed-environment`), which blocks `pip install` into the system Python to avoid breaking OS tools. Use one of these supported workflows:

### Option 1: Install System Packages via `apt` (Great for Pre-packaged Libraries)

```bash
sudo apt update
sudo apt install python3-gpiozero python3-smbus2 python3-requests
```

### Option 2: Python Virtual Environment (`venv`)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install gpiozero smbus2 requests fastapi
python my_script.py
deactivate
```

### Option 3: `uv` (Seen in `console.log`)

If you use [`uv`](https://docs.astral.sh/uv/), note the exact syntax for running one-off scripts with dependencies (in `console.log`, `uvx -- with requests ...` failed because of a space in `--with`):

```bash
# Run a script with temporary dependencies (correct syntax)
uv run --with requests --with smbus2 my_script.py

# Or run an ASGI app with FastAPI + Uvicorn
uvx --with fastapi uvicorn server:app --host 0.0.0.0 --port 8000
```

**Official Docs:**

- [Raspberry Pi OS — Using `pip` with Python Virtual Environments](https://www.raspberrypi.com/documentation/computers/os.html#python-on-raspberry-pi)
- [Python `venv` Documentation](https://docs.python.org/3/library/venv.html)

---

## 4. CLI GPIO Tools (`pinctrl` vs `raspi-gpio`)

[console.log](./console.log) shows extensive terminal testing of GPIO pins without writing Python scripts.

### `pinctrl` (Current Official Tool — Recommended)

`pinctrl` works across Raspberry Pi 4, Pi 5, and older models. In [console.log](./console.log), it was built from [`raspberrypi/utils`](https://github.com/raspberrypi/utils/tree/master/pinctrl) (or can be installed via `sudo apt install pinctrl` on current Raspberry Pi OS).

| Command | Description |
| ------- | ----------- |
| `pinctrl` (or `sudo pinctrl`) | Print current direction, pull, level, and alt-function of every GPIO |
| `pinctrl -p` | Show states mapped to the 40-pin physical header |
| `pinctrl get 2,3` | Inspect only `GPIO2` and `GPIO3` |
| `pinctrl 17 op dh` | Set `GPIO17` to **o**ut**p**ut (`op`) and **d**rive **h**igh (`dh`, 3.3V) |
| `pinctrl 17 op dl` | Set `GPIO17` to **o**ut**p**ut (`op`) and **d**rive **l**ow (`dl`, 0V) |
| `pinctrl 2,3 a0 pn` | Restore `GPIO2` and `GPIO3` to **A**LT**0** (`a0`, I2C1) with **p**ull-**n**one (`pn`) |
| `pinctrl help` | Show all supported options and pin modes |

> [!TIP]
> Notice the argument order in `pinctrl`: **`pinctrl <pin> <mode> <level>`** (for example `pinctrl 17 op dh`). In [console.log](./console.log) line 310, `pinctrl op dh 17` failed because the pin number must come before `op dh`.

### `raspi-gpio` (Legacy Tool — Deprecated on Pi 5)

In [console.log](./console.log) (lines 451–488), `raspi-gpio` was used repeatedly to diagnose and recover from `GPIO2` (`SDA1`) being reset out of I2C mode after running `uv run gas_sensor\ copy.py --with requests`:

```bash
# Check the current mode of GPIO2 (SDA1) and GPIO3 (SCL1)
raspi-gpio get 2,3

# Restore GPIO2 (and GPIO3 if needed) to ALT0 (a0) with no pull (pn) so I2C works again
sudo raspi-gpio set 2 a0 pn
sudo raspi-gpio set 3 a0 pn
```

> [!NOTE]
> **Why did running the `requests` script reset `GPIO2`/`GPIO3`?**
> Python's `requests` HTTP library does not modify GPIO pin muxing by itself. However, if the script using `requests` (such as `gas_sensor copy.py`) **or** the HTTP server endpoint it calls (such as `server.py`) also initializes or cleans up `GPIO2`/`GPIO3` (for example via `gpiozero`, `RPi.GPIO` + `GPIO.cleanup()`, or a shell call), the pin is switched from `ALT0` (`SDA1`/`SCL1`) back to a general GPIO pin (`OUTPUT`/`INPUT`). To prevent having to re-run `raspi-gpio set 2 a0 pn`, remove all references to pins `2` and `3` from both client scripts and server endpoints and move those outputs to free pins (`GPIO17`, `GPIO27`, `GPIO22`, `GPIO23`, `GPIO24`).

*(On Raspberry Pi 4, `raspi-gpio` still works, though `pinctrl` replaces it across all models including Pi 5.)*

**Official Docs:**

- [`pinctrl` README (`raspberrypi/utils`)](https://github.com/raspberrypi/utils/blob/master/pinctrl/README.md)
- [Raspberry Pi GPIO History & Best Practices Whitepaper (PDF)](https://pip-assets.raspberrypi.com/categories/685-app-notes-guides-whitepapers/documents/RP-006553-WP-2-A%20history%20of%20GPIO%20usage%20on%20Raspberry%20Pi%20devices,%20and%20current%20best%20practices.pdf)

---

## 5. Quick Command Cheat Sheet (From `console.log`)

| Task | Command |
| ---- | ------- |
| View board & 40-pin header diagram | `pinout` |
| Check Pi IP address for SSH / HTTP | `ip addr` |
| Inspect all GPIO pin modes | `sudo pinctrl` |
| Turn `GPIO17` ON / OFF from CLI | `pinctrl 17 op dh` / `pinctrl 17 op dl` |
| List GPIO chips (`libgpiod`) | `gpiodetect` |
| Run a Python script | `python3 ledonly.py` |
| Open interactive Raspberry Pi settings | `sudo raspi-config` |
