HOST ?= 0.0.0.0
PORT ?= 8000
REAL_CSV ?= backend/gas_readings.csv
MOCK_CSV ?= test/gas_readings.csv
SERVER_CMD = uvx --with fastapi uvicorn backend.server:app --host $(HOST) --port $(PORT)

.PHONY: help run_server run_logger run_all mock_logger mock_server run_mock check_i2c check_pin_is_i2c_or_not

help:
	@echo "Real Raspberry Pi mode:"
	@echo "  make run_all     - Start backend/server.py + backend/adc_converter.py"
	@echo "  make run_server  - Start backend/server.py reading $(REAL_CSV)"
	@echo "  make run_logger  - Start backend/adc_converter.py (real I2C + buzzer)"
	@echo "Mock mode (no Pi hardware needed):"
	@echo "  make run_mock    - Start backend/server.py + test/mock_logger.py"
	@echo "  make mock_server - Start backend/server.py reading $(MOCK_CSV)"
	@echo "  make mock_logger - Start test/mock_logger.py writing $(MOCK_CSV)"
	@echo "I2C diagnostics:"
	@echo "  make check_i2c"
	@echo "  make check_pin_is_i2c_or_not"

run_server:
	GAS_DATA_FILE=$(REAL_CSV) $(SERVER_CMD)

run_logger:
	GAS_DATA_FILE=$(REAL_CSV) python3 backend/adc_converter.py

run_all:
	@GAS_DATA_FILE=$(REAL_CSV) $(SERVER_CMD) & \
	SERVER_PID=$$!; \
	trap 'kill $$SERVER_PID 2>/dev/null || true' INT TERM EXIT; \
	GAS_DATA_FILE=$(REAL_CSV) python3 backend/adc_converter.py

mock_logger:
	GAS_DATA_FILE=$(MOCK_CSV) python3 test/mock_logger.py

mock_server:
	GAS_DATA_FILE=$(MOCK_CSV) $(SERVER_CMD)

run_mock:
	@GAS_DATA_FILE=$(MOCK_CSV) $(SERVER_CMD) & \
	SERVER_PID=$$!; \
	trap 'kill $$SERVER_PID 2>/dev/null || true' INT TERM EXIT; \
	GAS_DATA_FILE=$(MOCK_CSV) python3 test/mock_logger.py

check_i2c:
	i2cdetect -y 1
	i2cget -y 1 0x48 0x40

check_pin_is_i2c_or_not:
	pinctrl get 2,3 2>/dev/null || raspi-gpio get 2,3
