# I2C & External ADC Converter Guide for Raspberry Pi

> [!NOTE]
> This guide documents the I2C setup, `i2c-tools` commands, captured output files, and troubleshooting steps from [console.log](./console.log), and provides Python tutorials for reading an external I2C Analog-to-Digital Converter (ADC).
> For digital GPIO basics, see [intro to raspberry pi.md](./intro%20to%20raspberry%20pi.md) and [gpio_python_and_cli_guide.md](./gpio_python_and_cli_guide.md).

---

## 1. Why Raspberry Pi Needs an External ADC

Unlike microcontrollers such as Arduino or ESP32, **the Raspberry Pi has no built-in Analog-to-Digital Converter (ADC)**. Its 40-pin GPIO header only understands **digital** voltage levels:

- **LOW (`0`)**: `~0V`
- **HIGH (`1`)**: `~3.3V`

When you connect an analog sensor (such as a gas sensor like MQ-2/MQ-135, potentiometer, LDR light sensor, or soil moisture sensor), the sensor outputs a continuously varying analog voltage (for example `0V` to `3.3V`). An external ADC converts that analog voltage into a digital number and sends it to the Raspberry Pi over **I2C** (2 wires: `SDA` + `SCL`) or **SPI**.

### Common I2C ADCs Used with Raspberry Pi

| Chip | Resolution | Channels | Default I2C Address | Notes |
| ---- | ---------- | -------- | ------------------- | ----- |
| **PCF8591** | 8-bit (`0–255`) | 4 analog inputs (`AIN0`–`AIN3`) + 1 DAC output (`AOUT`) | `0x48` | Matches your `i2cget` command `0x48 0x40` and 1-byte `0xb7` output! |
| **ADS1115** | 16-bit (`-32768..32767`) | 4 single-ended (or 2 differential) | `0x48` | Higher precision; uses 16-bit register reads (`0x00` conversion, `0x01` config) |

---

## 2. Wiring an I2C ADC to the Raspberry Pi 4B

From [pinout.txt](./pinout.txt), the Raspberry Pi 4B exposes **I2C Bus 1 (`I2C1`)** on physical pins 3 and 5:

| ADC Pin | Raspberry Pi Physical Pin (J8) | BCM Pin | Purpose |
| ------- | ------------------------------ | ------- | ------- |
| `VCC`   | Pin 1 (or Pin 17)              | `3V3`   | 3.3V power supply (**recommended** to match Pi 3.3V I2C logic) |
| `GND`   | Pin 6 (or Pin 9, 14, 20...)    | `GND`   | Common ground |
| `SDA`   | Pin 3                          | `GPIO2` | I2C1 Serial Data (has onboard `1.8 kΩ` pull-up to 3.3V) |
| `SCL`   | Pin 5                          | `GPIO3` | I2C1 Serial Clock (has onboard `1.8 kΩ` pull-up to 3.3V) |

> [!CAUTION]
> **3.3V Logic Warning:** Raspberry Pi GPIO pins (`SDA` / `SCL`) are **not 5V tolerant**. Power your I2C ADC breakout from `3.3V` (Pin 1) whenever supported, or use a bidirectional I2C logic-level shifter if the sensor/ADC requires `5V`.

**Official Docs:**

- [Raspberry Pi Documentation — I2C Interface & Pinout](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#i2c)

---

## 3. Enabling I2C on Raspberry Pi OS

I2C is disabled by default on a fresh Raspberry Pi OS install.

### Method A: `raspi-config` (Interactive or One-Line CLI)

As run in [console.log](./console.log):

```bash
sudo raspi-config
```

1. Select **3 Interface Options**
2. Select **I5 I2C**
3. Choose **\<Yes\>** to enable the ARM I2C interface
4. Select **Finish** and reboot if prompted (`sudo reboot`)

Or enable it non-interactively in one command:

```bash
sudo raspi-config nonint do_i2c 0
```

### Method B: Manual Configuration in `config.txt`

`raspi-config` adds the following Device Tree parameter to `/boot/firmware/config.txt` (or `/boot/config.txt` on older OS releases):

```ini
dtparam=i2c_arm=on
```

### Install `i2c-tools` & Verify `/dev/i2c-1`

```bash
sudo apt update
sudo apt install -y i2c-tools
ls -l /dev/i2c-*
```

**Official Docs:**

- [Raspberry Pi Configuration (`raspi-config`)](https://www.raspberrypi.com/documentation/computers/configuration.html#raspi-config)
- [Raspberry Pi `config.txt` — Device Tree Parameters](https://www.raspberrypi.com/documentation/computers/config_txt.html)

---

## 4. I2C CLI Commands Explained (`i2c-tools` + Your Output Files)

### Step 1: List Available I2C Buses (`i2cdetect -l`)

Output saved in [abailable_i2c.txt](./abailable_i2c.txt):

```text
i2c-20 i2c        fef04500.i2c                     I2C adapter
i2c-1 i2c        bcm2835 (i2c@7e804000)           I2C adapter
i2c-21 i2c        fef09500.i2c                     I2C adapter
```

- **`i2c-1` (`bcm2835 (i2c@7e804000)`)**: This is **your user GPIO header I2C bus** (`GPIO2`/`GPIO3`). Always pass **`1`** to `i2cdetect`, `i2cget`, `i2cdump`, and `SMBus(1)`.
- **`i2c-20` and `i2c-21`**: Internal Broadcom VideoCore HDMI DDC buses on Raspberry Pi 4 (used for monitor EDID detection, not the 40-pin header).

### Step 2: Check Supported Bus Capabilities (`i2cdetect -F 1`)

Output saved in [i2c_data.txt](./i2c_data.txt):

```text
Functionalities implemented by /dev/i2c-1:
I2C                              yes
SMBus Quick Command              yes
SMBus Send Byte                  yes
SMBus Receive Byte               yes
SMBus Write Byte                 yes
SMBus Read Byte                  yes
SMBus Write Word                 yes
SMBus Read Word                  yes
SMBus Process Call               yes
SMBus Block Write                yes
SMBus Block Read                 no
SMBus Block Process Call         no
SMBus PEC                        yes
I2C Block Write                  yes
I2C Block Read                   yes
```

This confirms `/dev/i2c-1` supports all standard SMBus byte/word reads & writes as well as raw I2C block read/write transactions.

### Step 3: Scan the Bus for Connected Devices (`i2cdetect -y 1`)

Output saved in [adc_output.txt](./adc_output.txt):

```text
     0  1  2  3  4  5  6  7  8  9  a  b  c  d  e  f
00:                         -- -- -- -- -- -- -- -- 
10: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- 
20: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- 
30: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- 
40: -- -- -- -- -- -- -- -- 48 -- -- -- -- -- -- -- 
50: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- 
60: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- 
70: -- -- -- -- -- -- -- --                         
```

**How to read the grid:**

- Rows are the high hex nibble (`00:`..`70:`), columns are the low hex nibble (`0`..`f`).
- **`48`** in row `40:`, column `8` means an I2C slave device acknowledged at **7-bit address `0x48`**.
- `-y` disables the interactive confirmation prompt (`Continue? [Y/n]`).
- `--` means no device responded at that address; `UU` (if ever seen) means probing was skipped because a Linux kernel driver owns that address.

### Step 4: Read Values with `i2cget`

In [console.log](./console.log), you ran:

```bash
i2cget -y 1 0x48 0x40
i2cget -y 1 0x48
```

And captured the result in [it2cget.txt](./it2cget.txt):

```text
0xb7
```

**What those arguments mean:**

- `1`: I2C bus number (`/dev/i2c-1`)
- `0x48`: 7-bit I2C chip address of the ADC
- `0x40` (optional `data-address` / control byte): Selects the register or control byte before reading (for PCF8591, `0x40` selects **AIN0** with DAC enabled; `0x41` selects **AIN1**, `0x42` **AIN2**, `0x43` **AIN3**).
- `0xb7`: Hexadecimal byte returned by the ADC (`0xb7` = `183` decimal). On an 8-bit ADC powered at `3.3V`:
  $$\text{Voltage} = \frac{183}{255} \times 3.3\text{V} \approx 2.37\text{V}$$

### Step 5: Inspect Registers with `i2cdump` (Use with Care)

In [console.log](./console.log):

```bash
i2cdump -y 1 0x48
```

> [!WARNING]
> As noted in the `i2cdump(8)` manual page, reading arbitrary register addresses on some chips can trigger side effects or alter control state (for instance, on PCF8591 writing register addresses `0x00..0xff` while probing changes the control register!). Prefer `i2cget` for ADC chips once you know the target control/register byte.

**Official Docs:**

- [Debian Manpage: `i2cdetect(8)`](https://manpages.debian.org/unstable/i2c-tools/i2cdetect.8.en.html)
- [Debian Manpage: `i2cget(8)`](https://manpages.debian.org/unstable/i2c-tools/i2cget.8.en.html)
- [Debian Manpage: `i2cdump(8)`](https://manpages.debian.org/unstable/i2c-tools/i2cdump.8.en.html)
- [Linux Kernel I2C Documentation](https://www.kernel.org/doc/html/latest/i2c/index.html)

---

## 5. How the PCF8591 ADC Control Byte Works (`0x40`–`0x43`)

In [console.log](./console.log), `i2cget -y 1 0x48 0x40` and `i2cget -y 1 0x48 0x41` were used. Those values (`0x40`, `0x41`) match the **PCF8591** 8-bit 4-channel ADC/DAC control byte:

```text
Bit:   7     6     5   4     3     2     1   0
     [ 0 ] [DAC] [ Input ] [ 0 ] [Auto] [Channel]
             1      00             0      00..11
```

| Control Byte | Binary | Meaning |
| ------------ | ---------- | ------- |
| `0x40` | `0100 0000` | DAC enabled, 4 single-ended inputs, read **AIN0** (Channel 0) |
| `0x41` | `0100 0001` | DAC enabled, 4 single-ended inputs, read **AIN1** (Channel 1) |
| `0x42` | `0100 0010` | DAC enabled, 4 single-ended inputs, read **AIN2** (Channel 2) |
| `0x43` | `0100 0011` | DAC enabled, 4 single-ended inputs, read **AIN3** (Channel 3) |

> [!IMPORTANT]
> **Why you sometimes needed to run `i2cget` twice in `console.log`!**
> When the PCF8591 receives a control byte, the *first* byte you read back is the **result of the previous conversion**. A new conversion starts on the read clock and is returned on the *next* read. That is why in Python code you should perform **one dummy read** after changing channels, and use the **second read** as the current channel's reading.

---

## 6. Python Tutorials: Reading Your I2C ADC with `smbus2`

`smbus2` is the standard pure-Python library for I2C/SMBus on Linux (seen installed in [console.log](./console.log)).

### Installing `smbus2`

```bash
# Inside a virtual environment:
pip install smbus2

# Or using uv:
uv run --with smbus2 python3 adc_reader.py
```

### Tutorial 1: Reading One or All 4 Channels from a PCF8591 (`0x48`)

Save as `pcf8591_adc.py`:

```python
import time
from smbus2 import SMBus

I2C_BUS = 1
ADC_ADDRESS = 0x48
VREF = 3.3  # Set to 5.0 if VREF is 5V (only with level-shifted I2C!)


def read_channel(bus: SMBus, channel: int) -> int:
    """Read an 8-bit sample (0-255) from PCF8591 channel 0-3."""
    if not 0 <= channel <= 3:
        raise ValueError("Channel must be between 0 and 3")

    control_byte = 0x40 | channel
    bus.write_byte(ADC_ADDRESS, control_byte)

    # First read returns the previous conversion; second read returns fresh data.
    bus.read_byte(ADC_ADDRESS)
    return bus.read_byte(ADC_ADDRESS)


def raw_to_voltage(raw: int, vref: float = VREF) -> float:
    return (raw / 255.0) * vref


def main() -> None:
    with SMBus(I2C_BUS) as bus:
        print("Reading PCF8591 at 0x48 (Ctrl+C to stop)...")
        try:
            while True:
                readings = []
                for ch in range(4):
                    raw = read_channel(bus, ch)
                    volts = raw_to_voltage(raw)
                    readings.append(f"AIN{ch}: {raw:3d} ({volts:.2f}V)")
                print(" | ".join(readings))
                time.sleep(0.5)
        except KeyboardInterrupt:
            print("\nStopped.")


if __name__ == "__main__":
    main()
```

### Tutorial 2: Gas Sensor Threshold Alert (ADC + `gpiozero` Buzzer)

In [console.log](./console.log), `adc_converter.py`, `gas_sensor.py`, and [buzzer.py](./buzzer.py) were used together. Here is a complete pattern combining `smbus2` (analog gas sensor on `AIN0`) with `gpiozero.OutputDevice(17)` (buzzer on `GPIO17`, leaving `GPIO2`/`GPIO3` untouched for I2C):

```python
import time
from gpiozero import OutputDevice
from smbus2 import SMBus

ADC_ADDRESS = 0x48
GAS_CHANNEL = 0       # AIN0 -> control byte 0x40
THRESHOLD = 150       # Adjust based on clean-air baseline (0-255)

buzzer = OutputDevice(17)

try:
    with SMBus(1) as bus:
        while True:
            bus.write_byte(ADC_ADDRESS, 0x40 | GAS_CHANNEL)
            bus.read_byte(ADC_ADDRESS)  # Dummy read
            value = bus.read_byte(ADC_ADDRESS)

            print(f"Gas ADC raw: {value} (0x{value:02x})")
            if value >= THRESHOLD:
                buzzer.on()
            else:
                buzzer.off()

            time.sleep(0.5)
except KeyboardInterrupt:
    print("Stopping monitor...")
finally:
    buzzer.off()
    buzzer.close()
```

### Tutorial 3: Sending or Serving ADC Readings Over HTTP (`requests` / FastAPI)

In [console.log](./console.log), `requests` and `fastapi` (`uvicorn server:app --host 0.0.0.0 --port 8000`) were used to expose sensor readings over the local network:

```python
from fastapi import FastAPI
from smbus2 import SMBus

app = FastAPI()
ADC_ADDRESS = 0x48


@app.get("/adc/{channel}")
def get_adc(channel: int):
    if not 0 <= channel <= 3:
        return {"error": "channel must be 0..3"}
    with SMBus(1) as bus:
        bus.write_byte(ADC_ADDRESS, 0x40 | channel)
        bus.read_byte(ADC_ADDRESS)
        raw = bus.read_byte(ADC_ADDRESS)
    return {
        "channel": channel,
        "raw": raw,
        "voltage": round((raw / 255.0) * 3.3, 3),
    }
```

Run it with `uvx`:

```bash
uvx --with fastapi --with smbus2 uvicorn server:app --host 0.0.0.0 --port 8000
```

> [!NOTE]
> If you are using a **16-bit ADS1115** instead of a PCF8591, use the `adafruit-circuitpython-ads1x15` library or read 2-byte big-endian words from register `0x00` after writing the 16-bit config register `0x01`.

**Official Docs:**

- [`smbus2` Documentation (`smbus2.readthedocs.io`)](https://smbus2.readthedocs.io/)
- [`smbus2` on PyPI](https://pypi.org/project/smbus2/)
- [GPIO Zero `OutputDevice` API](https://gpiozero.readthedocs.io/en/stable/api_output.html)

---

## 7. Troubleshooting Common I2C Pitfalls (Observed in `console.log`)

1. **`i2cdetect -y 1` suddenly shows all `--` or `GPIO2`/`GPIO3` keep resetting to general GPIO (repeatedly seen in `console.log` lines 451–488):**
   - **Symptom observed in `console.log`:** Every time `uv run gas_sensor\ copy.py --with requests` ran, `GPIO2` (`SDA1`) reverted from `ALT0` (`a0`) back to a general-purpose GPIO pin, breaking `i2cdetect -y 1`, `i2cget -y 1 0x48`, and `adc_converter.py` until `sudo raspi-gpio set 2 a0 pn` was run again.
   - **Why this happens:** The `requests` HTTP module itself is pure networking and does not touch GPIO hardware. When running a `requests`-based script causes `GPIO2`/`GPIO3` to reset, one of these is happening behind the scenes:
     1. **The script itself (or an imported module)** initializes or cleans up `GPIO2` or `GPIO3` (for example `LED(2)`, `OutputDevice(2)`, `GPIO.setup(2, ...)`, or `GPIO.cleanup()` on exit, which resets the pin to general `INPUT` instead of `ALT0`).
     2. **The HTTP request triggers a server handler** (e.g., an endpoint in `server.py`) that toggles an LED/buzzer/device configured on `GPIO2` or `GPIO3`.
     3. **Another script or CLI test** (`ledonly.py`, `lled_dance.py`, `abc.py`, or `pinctrl 2 op dh`) touched `GPIO2`/`GPIO3`.
   - **How to find what is resetting pin 2 or 3:**

     ```bash
     # 1. Search all Python files in your project (including server.py and gas_sensor copy.py)
     grep -rnE "(LED|OutputDevice|setup|cleanup|pinctrl|raspi-gpio).*(2|3)" *.py

     # 2. Check pin mode immediately before and after running your script
     pinctrl get 2,3        # or: raspi-gpio get 2,3
     ```

     Both pins **must** show `a0` / `ALT0` (`SDA1` and `SCL1`) for I2C to function.
   - **Quick Fix (Restore I2C without rebooting):**

     ```bash
     sudo pinctrl 2,3 a0 pn
     # Or on legacy raspi-gpio:
     sudo raspi-gpio set 2 a0 pn
     sudo raspi-gpio set 3 a0 pn
     ```

   - **Permanent Fix:** Never use `GPIO2` or `GPIO3` for LEDs, buzzers, or `GPIO.cleanup()` in any client script (`gas_sensor copy.py`, `abc.py`, etc.) or server endpoint (`server.py`) while I2C is enabled. Reassign any LEDs/actuators to free pins such as `GPIO17`, `GPIO27`, `GPIO22`, `GPIO23`, or `GPIO24`.
   - **Temporary Shell Safeguard (if a third-party script keeps changing pin 2):**

     ```bash
     uv run --with requests "gas_sensor copy.py" && sudo pinctrl 2,3 a0 pn
     ```

2. **Confusing the chip address (`0x48`) with the control byte (`0x40`):**
   - `i2cget -y 1 0x40` fails with a read error because no chip exists at address `0x40` (`adc_output.txt` shows the chip is at `0x48`).
   - Correct command: `i2cget -y 1 0x48 0x40`.

3. **Copy-paste en-dash (`–`) instead of hyphen (`-`):**
   - In `console.log` lines 337–347, `i2cdetect –y 1` used a Unicode en-dash (`–`) instead of ASCII minus (`-`), causing argument parsing errors. Always type `-y`.

4. **Reading stale data from PCF8591:**
   - Remember to discard the first `read_byte()` after writing a new control byte (`0x40`–`0x43`) and keep the second `read_byte()`.

---

## 8. Official Documentation Index

- [Raspberry Pi Documentation — I2C](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#i2c)
- [Raspberry Pi Documentation — GPIO & 40-pin Header](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio)
- [Raspberry Pi Configuration (`raspi-config`)](https://www.raspberrypi.com/documentation/computers/configuration.html#raspi-config)
- [Raspberry Pi `config.txt` Documentation](https://www.raspberrypi.com/documentation/computers/config_txt.html)
- [`pinctrl` Tool README](https://github.com/raspberrypi/utils/blob/master/pinctrl/README.md)
- [Debian Manpage: `i2cdetect(8)`](https://manpages.debian.org/unstable/i2c-tools/i2cdetect.8.en.html)
- [Debian Manpage: `i2cget(8)`](https://manpages.debian.org/unstable/i2c-tools/i2cget.8.en.html)
- [Debian Manpage: `i2cdump(8)`](https://manpages.debian.org/unstable/i2c-tools/i2cdump.8.en.html)
- [Linux Kernel I2C Documentation](https://www.kernel.org/doc/html/latest/i2c/index.html)
- [`smbus2` Documentation](https://smbus2.readthedocs.io/) / [`smbus2` PyPI](https://pypi.org/project/smbus2/)
- [GPIO Zero Documentation](https://gpiozero.readthedocs.io/)
- [Interactive Pinout (`pinout.xyz`)](https://pinout.xyz/)
