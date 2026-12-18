.PHONY: help run_server run_logger run_firebase_sync run_all_local run_all_firebase mock_server mock_logger mock_firebase_server mock_firebase_logger mock_firebase_sync run_mock run_mock_with_firebase run_frontend check_i2c check_pin_is_i2c_or_not

help:
	@echo "=== Real Raspberry Pi (backend/) ==="
	@echo "  make run_server   - Start FastAPI server (backend/server.py)"
	@echo "  make run_logger   - Start real sensor logger (backend/main_logger.py)"
	@echo "  make run_all_local - Run backend server + real logger + frontend"
	@echo "  make run_all_firebase - Run backend + logger + Firebase sync + frontend"
	@echo ""
	@echo "=== Mock Testing (test/ - no Pi needed) ==="
	@echo "  make mock_server  - Start mock FastAPI server (test/server.py)"
	@echo "  make mock_logger  - Start mock data generator (test/mock_logger.py)"
	@echo "  make mock_firebase_server - Start API using test mock data"
	@echo "  make mock_firebase_logger - Generate test mock data"
	@echo "  make mock_firebase_sync - Sync mock CSV to Firebase and send alerts"
	@echo "  make run_mock     - Run mock server + mock logger + frontend"
	@echo "  make run_mock_with_firebase - Run mock server + logger + Firebase sync + frontend"
	@echo ""
	@echo "=== Frontend (frontend/) ==="
	@echo "  make run_frontend - Serve dashboard UI at http://localhost:5500"
	@echo ""
	@echo "=== Raspberry Pi I2C Checks ==="
	@echo "  make check_i2c"
	@echo "  make check_pin_is_i2c_or_not"

# --- Real Raspberry Pi ---

run_server:
	uvx --with fastapi uvicorn backend.server:app --host 0.0.0.0 --port 8000

run_logger:
	python3 backend/main_logger.py

run_firebase_sync:
	python3 backend/firebase_sync.py

run_all_local:
	$(MAKE) -j3 run_server run_logger run_frontend

run_all_firebase:
	$(MAKE) -j4 run_server run_logger run_frontend run_firebase_sync

# --- Mock Testing (No Pi Hardware) ---

mock_server:
	uvx --with fastapi uvicorn test.server:app --host 0.0.0.0 --port 8000

mock_logger:
	python3 test/mock_logger.py

mock_firebase_server:
	GAS_DATA_FILE=test/mock_sensor_readings.csv uvx --with fastapi uvicorn test.server:app --host 0.0.0.0 --port 8000

mock_firebase_sync:
	python3 test/firebase_sync.py

mock_firebase_logger:
	python3 test/mock_logger.py

run_mock:
	$(MAKE) -j3 mock_server mock_logger run_frontend

run_mock_with_firebase:
	$(MAKE) -j4 mock_firebase_server mock_firebase_logger mock_firebase_sync run_frontend

# --- Local Frontend ---

run_frontend:
	python3 -m http.server 5500 --directory frontend

# --- Raspberry Pi I2C Checks ---

check_i2c:
	i2cdetect -y 1
	i2cget -y 1 0x48 0x40

check_pin_is_i2c_or_not:
	pinctrl get 2,3 2>/dev/null || raspi-gpio get 2,3
