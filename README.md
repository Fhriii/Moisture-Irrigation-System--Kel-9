# Smart Soil Watering System (Website Dashboard + Backend)

Project Akhir Mata Kuliah Pemrograman Komputer - Teknologi Rekayasa Internet.

## Arsitektur Sistem
- **IoT (ESP32 / Wokwi)** -> MQTT Broker (`broker.hivemq.com:1883`)
- **Backend (Python)**:
  - Framework: **FastAPI**
  - Database: **SQLite** (`smart_soil.db`)
  - Konsep Pemrograman: **Object-Oriented Programming (Class)**
    1. `SoilAnalyzer` (`analyzer.py`): Mengklasifikasikan status tanah dan menghitung statistik (rata-rata, min, max, tren).
    2. `DatabaseManager` (`database.py`): Mengelola tabel `sensor_log` dan `watering_log`.
    3. `MQTTHandler` (`mqtt_client.py`): Menangani koneksi subscriber di background dan pengiriman perintah.
- **Frontend (Web Dashboard)**:
  - HTML5, Vanilla CSS (tema fresh green/earthy).
  - Update realtime via **MQTT.js** (WebSocket: `wss://broker.hivemq.com:8884/mqtt`).
  - Grafik riwayat sensor via **Chart.js**.

---

## Cara Menjalankan di Komputer / Laptop

### Menjalankan firmware ESP32 di Wokwi

Panduan untuk menjalankan simulator MicroPython ESP32 dari VS Code, termasuk setup rangkaian, firmware, dan MQTT: [iot/README.md](iot/README.md).

### 1. Buat Virtual Environment & Install Dependensi
Buka terminal di folder project ini:
```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Jalankan Server Backend
```powershell
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Buka Dashboard di Browser
- Dashboard Web: [http://127.0.0.1:8000](http://127.0.0.1:8000)
- Dokumentasi REST API (Swagger): [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

---

## Topik MQTT
- **Data Sensor (ESP32 -> Backend & Web)**: `tri/kel9/soil/data`
- **Perintah Kontrol (Web/Backend -> ESP32)**: `tri/kel9/soil/command`
