# Understanding Raspberry Pi 

![rpi diagram](https://www.raspberrypi.com/documentation/computers/images/GPIO-Pinout-Diagram-2.png?hash=df7d7847c57a1ca6d5b2617695de6d46)
[Documentation](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio)

## Programming Interface Understanding pin Numbering
In python programming interface, The old library used is `Rpi.GPIO`
But it is deprecated, so `gpiozero` library used
The pin Numbering in board vs GPIO pin numbering is different.
### BCM vs Board Pin Numbering

![numbering of pins](https://www.raspberrypi.com/documentation/computers/images/GPIO.png?hash=335edaa0c254546813319d80556f842f)
![](https://api.kapa.ai/images/51511baa-5940-49d0-9773-2478470a4317/142c4ac2-5aef-4dee-b7ed-1193bc944acc/?sig=613e402b92de7df96f8e79416e0f4cca6a74a72d1a5fe505685e7d5b7c89ea22&exp=1790303673)
There are two different ways to refer to GPIO pins on a Raspberry Pi, and understanding the difference is important when using any GPIO library.
#### Board Pin Numbering (Physical)
- Refers to the **physical position** of the pin on the 40-pin header
- Numbered **sequentially 1 to 40**, starting from pin 1 (3.3 V) at the top-left
- Does **not** change across Raspberry Pi models
- Easy to use with a physical pinout diagram

[[GPIO docs](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio)]

#### BCM Numbering (Broadcom / Logical GPIO)

- Refers to the **Broadcom SoC GPIO number** — the logical GPIO number used internally by the chip
- These are the numbers labelled as `GPIO2`, `GPIO17`, `GPIO27` etc. on pinout diagrams
- **Not in sequential order** relative to physical pin positions
- These are the numbers you use in your **code**

> [!NOTE] "The pin number labels shown correspond to the _logical_ GPIO pin numbers you'll use in your code, rather than the _physical_ pin numbers."

[[Beginners Guide](https://magazine.raspberrypi.com/books/beginners-guide-6th-ed-buy-now#page=132)]

#### How Each Library Uses Them

##### RPi.GPIO — You must explicitly choose the mode

```python
from RPi import GPIO

# Use BCM (logical GPIO numbers)
GPIO.setmode(GPIO.BCM)
GPIO.setup(17, GPIO.OUT)   # Refers to GPIO17

# OR use Board (physical pin numbers)
GPIO.setmode(GPIO.BOARD)
GPIO.setup(11, GPIO.OUT)   # Refers to physical pin 11 (which is GPIO17)
```

You **must** call `GPIO.setmode()` before anything else — this is part of the boilerplate that RPi.GPIO requires. [[Simple Electronics book](https://magazine.raspberrypi.com/books/simple-electronics-with-gpio-zero-2nd-edition#page=19)]

##### GPIO Zero — Always uses BCM numbers, no mode setting needed

```python
from gpiozero import LED

led = LED(17)   # Always BCM — refers to GPIO17, no setup needed
```

GPIO Zero **always uses BCM numbering** by default and requires no `setmode()` call, keeping the code minimal. [[Raspberry Pi OS docs](https://www.raspberrypi.com/documentation/computers/os.html#use-gpio-from-python)]

#### Quick Comparison Example

Both of the following refer to the **same physical pin** (physical pin 11 = GPIO 17):

| Library   | BCM mode                                    | Board mode                                    |     |
| --------- | ------------------------------------------- | --------------------------------------------- | --- |
| RPi.GPIO  | `GPIO.setmode(GPIO.BCM)` → `setup(17, ...)` | `GPIO.setmode(GPIO.BOARD)` → `setup(11, ...)` |     |
| GPIO Zero | `LED(17)` — always BCM                      | Not supported                                 |     |

### Summary

| Feature           | BCM                       | Board                        |     |
| ----------------- | ------------------------- | ---------------------------- | --- |
| Based on          | Broadcom chip GPIO number | Physical pin position (1–40) |     |
| Sequential order  | No                        | Yes                          |     |
| Used in code      | Yes (recommended)         | Optional (RPi.GPIO only)     |     |
| GPIO Zero support | Yes                       | No                           |     |
| RPi.GPIO support  | Yes (`GPIO.BCM`)          | Yes (`GPIO.BOARD`)           |     |

> **Recommendation:** Use **BCM numbering** — it is what all pinout diagrams, datasheets, and GPIO Zero use by default. [[GPIO docs](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio)]

### RPi.GPIO vs GPIO Zero

Both libraries let you control Raspberry Pi GPIO pins from Python, but they differ significantly in ease of use and capability.
#### GPIO Zero (Recommended)
GPIO Zero is the **recommended** library for most users. It sits _above_ lower-level libraries (including RPi.GPIO) and provides a high-level, device-oriented interface. [[GPIO Zero docs](https://www.raspberrypi.com/documentation/computers/os.html#use-gpio-from-python)]

**Key advantages:**
- Pre-installed on Raspberry Pi OS
- "Zero boilerplate" philosophy — minimal setup code required
- Includes ready-made interfaces for LEDs, buttons, sensors, motors, ADCs, robotics kits, and more
- Straightforward logic (no curious pin-state inversions to worry about)
- Supports swappable **pin factories** (e.g. `lgpio`) for compatibility with Raspberry Pi 5
#### RPi.GPIO
RPi.GPIO is a lower-level library that gives you direct access to the GPIO pins themselves, rather than the devices connected to them.

**Limitations to be aware of:**
- More boilerplate code required for even simple tasks
- **Not recommended for real-time or time-critical applications** (Python garbage collection can affect timings)
- Does **not** support SPI, I 2 C, hardware PWM, or serial ports
- Uses direct hardware access — **does not support Raspberry Pi 5**
    - For Pi 5, use `rpi-lgpio` instead, which provides the same API but uses `libgpiod` as the backend [[GPIO history whitepaper](https://pip-assets.raspberrypi.com/categories/685-app-notes-guides-whitepapers/documents/RP-006553-WP-2-A%20history%20of%20GPIO%20usage%20on%20Raspberry%20Pi%20devices,%20and%20current%20best%20practices.pdf#page=9)]


**In short:** use **GPIO Zero** for most projects — it's simpler, more readable, and better supported across all current Raspberry Pi models. Only reach for RPi.GPIO if you have a specific reason to work at a lower level of abstraction. [[GPIO Zero docs](https://www.raspberrypi.com/documentation/computers/os.html#use-gpio-from-python)]

## RPi.GPIO vs GPIO Zero — LED Blink Comparison

Here is the same LED blinking task implemented in both libraries, side by side.
### RPi.GPIO version

```python
from RPi import GPIO

GPIO.setmode(GPIO.BCM)
GPIO.setwarnings(False)
GPIO.setup(17, GPIO.OUT)

while True:
    GPIO.output(17, GPIO.HIGH)
    GPIO.output(17, GPIO.LOW)
```

> **Note:** The knowledge sources do not include a full RPi.GPIO LED blink example with `sleep()`, so the exact timing implementation above is inferred from the button example pattern shown in the sources. [[GPIO history whitepaper](https://pip-assets.raspberrypi.com/categories/685-app-notes-guides-whitepapers/documents/RP-006553-WP-2-A%20history%20of%20GPIO%20usage%20on%20Raspberry%20Pi%20devices,%20and%20current%20best%20practices.pdf#page=9)]

---

### GPIO Zero version

```python
from gpiozero import LED
from time import sleep

led = LED(17)

while True:
    led.on()
    sleep(1)
    led.off()
    sleep(1)
```

[[Raspberry Pi OS docs](https://www.raspberrypi.com/documentation/computers/os.html#use-gpio-from-python)]

Or even simpler, using the built-in `blink()` method:

```python
from gpiozero import LED
from signal import pause

led = LED(17)
led.blink()
pause()
```

You can also customise timing, repetitions, and threading:

```python
led.blink(on_time=1, off_time=2, n=3, background=True)
```

[[Simple Electronics book](https://magazine.raspberrypi.com/books/simple-electronics-with-gpio-zero-2nd-edition#page=25)]

---

### Code difference comparison

| Aspect                 | RPi.GPIO                                | GPIO Zero                          |     |
| ---------------------- | --------------------------------------- | ---------------------------------- | --- |
| Setup required         | `setmode()`, `setwarnings()`, `setup()` | None — just declare `LED(pin)`     |     |
| Turn LED on            | `GPIO.output(pin, GPIO.HIGH)`           | `led.on()`                         |     |
| Turn LED off           | `GPIO.output(pin, GPIO.LOW)`            | `led.off()`                        |     |
| Built-in blink         | No                                      | Yes — `led.blink()`                |     |
| Toggle                 | Manual                                  | `led.toggle()`                     |     |
| Lines of code          | More                                    | Fewer                              |     |
| Abstraction level      | Pin-level                               | Device-level                       |     |
| Raspberry Pi 5 support | **No** (use `rpi-lgpio` instead)        | **Yes** (with `lgpio` pin factory) |     |
| Real-time suitability  | Not recommended                         | Not recommended                    |     |

[[GPIO history whitepaper](https://pip-assets.raspberrypi.com/categories/685-app-notes-guides-whitepapers/documents/RP-006553-WP-2-A%20history%20of%20GPIO%20usage%20on%20Raspberry%20Pi%20devices,%20and%20current%20best%20practices.pdf#page=9)]


GPIO Zero requires significantly less boilerplate, reads more naturally, and includes device-level conveniences like `blink()` and `toggle()`. RPi.GPIO forces you to think in terms of raw pin states (`HIGH`/`LOW`) and requires explicit pin configuration. For most projects — especially for beginners — **GPIO Zero is the recommended choice**. [[Simple Electronics book](https://magazine.raspberrypi.com/books/simple-electronics-with-gpio-zero-2nd-edition#page=19)]


[Different libraries for programming interface](https://pip-assets.raspberrypi.com/categories/685-app-notes-guides-whitepapers/documents/RP-006553-WP-2-A%20history%20of%20GPIO%20usage%20on%20Raspberry%20Pi%20devices,%20and%20current%20best%20practices.pdf#page=8)

## Other CLI Utilities Available in Raspberry Pi OS

The knowledge sources mention the following pre-installed command-line utilities in Raspberry Pi OS:
### GPIO / Pin Utilities

#### `pinctrl`

Displays and modifies GPIO and pin muxing state. Direct hardware access.

```bash
sudo pinctrl          # Display all GPIO states
sudo pinctrl -p       # Show 40-way header pin states
sudo pinctrl 17 op dh # Set GPIO17 HIGH
sudo pinctrl 17 op dl # Set GPIO17 LOW
pinctrl help          # Full usage guide
```

[[pinctrl README](https://github.com/raspberrypi/utils/blob/master/pinctrl/README.md)]

#### `libgpiod` tools (`gpiodetect`, `gpioget`, `gpioset`, `gpiomon`, `gpiofind`)

```bash
gpiodetect            # List all GPIO chips
gpiofind RGMII_MDIO   # Find a GPIO by name
gpioget gpiochip0 17  # Read GPIO17 value
gpioset gpiochip0 17=1  # Set GPIO17 HIGH
gpiomon gpiochip0 17  # Monitor GPIO17 for edge events
```

[[GPIO history whitepaper](https://pip-assets.raspberrypi.com/categories/685-app-notes-guides-whitepapers/documents/RP-006553-WP-2-A%20history%20of%20GPIO%20usage%20on%20Raspberry%20Pi%20devices,%20and%20current%20best%20practices.pdf#page=10)]

### Summary Table

| Tool         | Purpose                          | Requires sudo |
| ------------ | -------------------------------- | ------------- |
| `kmsprint`   | Display/monitor info             | No            |
| `vcgencmd`   | GPU info, temp, clocks, voltages | No            |
| `vclog`      | VideoCore GPU logs               | Yes           |
| `pinctrl`    | GPIO state/control (debug)       | Yes           |
| `gpiodetect` | List GPIO chips                  | No            |
| `gpioget`    | Read GPIO pin value              | No            |
| `gpioset`    | Set GPIO pin value               | No            |
| `gpiomon`    | Monitor GPIO edge events         | No            |
| `gpiofind`   | Find GPIO by name                | No            |
