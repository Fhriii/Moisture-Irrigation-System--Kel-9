import json
import paho.mqtt.client as mqtt

# ==============================================================
# CLASS: MQTTHandler
# Mengelola koneksi MQTT subscriber (background) dan publish command
# ==============================================================

class MQTTHandler:
    def __init__(self, broker: str, port: int, topic_data: str, topic_command: str, db_manager, analyzer):
        """
        Inisialisasi handler MQTT dengan konfigurasi broker, topik,
        serta dependensi objek database dan analyzer.
        """
        self.broker = broker
        self.port = port
        self.topic_data = topic_data
        self.topic_command = topic_command
        self.db = db_manager
        self.analyzer = analyzer

        # Inisialisasi MQTT client
        self.client = mqtt.Client(client_id="PythonBackend_SmartSoil")
        self.client.on_connect = self._on_connect
        self.client.on_message = self._on_message

    def _on_connect(self, client, userdata, flags, rc):
        """Callback ketika backend berhasil terhubung ke MQTT Broker."""
        if rc == 0:
            print(f"[MQTT] Terhubung ke {self.broker}:{self.port}. Subscribing: {self.topic_data}")
            self.client.subscribe(self.topic_data)
        else:
            print(f"[MQTT ERROR] Gagal terhubung ke broker, kode: {rc}")

    def _on_message(self, client, userdata, msg):
        """Callback ketika pesan data sensor diterima dari ESP32."""
        try:
            payload_str = msg.payload.decode("utf-8")
            data = json.loads(payload_str)

            moisture = float(data.get("moisture", 0.0))
            pump = str(data.get("pump", "OFF")).upper()
            mode = str(data.get("mode", "AUTO")).upper()

            # Jika field status kosong dari ESP32, klasifikasikan otomatis menggunakan class SoilAnalyzer
            status = data.get("status")
            if not status:
                status = self.analyzer.classify(moisture)
            else:
                status = str(status).upper()

            # Simpan ke SQLite menggunakan class DatabaseManager
            self.db.insert_sensor_log(moisture, status, pump, mode)
            print(f"[DATA DITERIMA] Kelembapan: {moisture}% | Status: {status} | Pompa: {pump} | Mode: {mode}")

        except Exception as e:
            print(f"[ERROR PARSING MQTT]: {e}")

    def start(self):
        """Memulai subscriber MQTT di background loop non-blocking."""
        try:
            self.client.connect(self.broker, self.port, 60)
            self.client.loop_start()
        except Exception as e:
            print(f"[MQTT ERROR] Gagal menghubungkan client: {e}")

    def send_command(self, pump: str, mode: str) -> bool:
        """Mengirim pesan perintah ke ESP32 melalui topik perintah."""
        try:
            payload = json.dumps({"pump": pump, "mode": mode})
            self.client.publish(self.topic_command, payload)
            print(f"[COMMAND SENT] Ke {self.topic_command}: {payload}")
            return True
        except Exception as e:
            print(f"[COMMAND ERROR] Gagal kirim perintah: {e}")
            return False
