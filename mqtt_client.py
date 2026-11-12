import json
import uuid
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

        # State aktif sistem (dikelola oleh dashboard kontrol)
        self.current_mode = "AUTO"
        self.current_pump = "OFF"

        # Inisialisasi MQTT client dengan Client ID unik acak agar tidak bentrok
        unique_client_id = f"FastAPI_Backend_{uuid.uuid4().hex[:8]}"
        try:
            # Mendukung paho-mqtt versi 2.x
            self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION1, client_id=unique_client_id)
        except Exception:
            # Fallback untuk paho-mqtt versi 1.x
            self.client = mqtt.Client(client_id=unique_client_id)

        self.client.on_connect = self._on_connect
        self.client.on_disconnect = self._on_disconnect
        self.client.on_message = self._on_message

    def _on_connect(self, client, userdata, flags, rc):
        """Callback ketika backend berhasil terhubung ke MQTT Broker."""
        if rc == 0:
            print(f"[MQTT] Terhubung ke {self.broker}:{self.port}. Subscribing: {self.topic_data}")
            self.client.subscribe(self.topic_data)
        else:
            print(f"[MQTT ERROR] Gagal terhubung ke broker, kode: {rc}")

    def _on_disconnect(self, client, userdata, rc):
        """Callback ketika koneksi ke broker terputus."""
        if rc != 0:
            print(f"[MQTT DISCONNECT] Terputus tak terduga, kode: {rc}")

    def _on_message(self, client, userdata, msg):
        """Callback ketika pesan data sensor diterima dari ESP32."""
        try:
            payload_str = msg.payload.decode("utf-8")
            data = json.loads(payload_str)

            moisture = float(data.get("moisture", 0.0))

            # Normalisasi status pompa (menangani boolean true/false atau string ON/OFF)
            raw_pump = data.get("pump")
            if isinstance(raw_pump, bool):
                pump = "ON" if raw_pump else "OFF"
            elif str(raw_pump).upper() in ["ON", "TRUE", "1"]:
                pump = "ON"
            else:
                pump = "OFF"

            # Pertahankan mode sistem aktif
            raw_mode = data.get("mode")
            if raw_mode:
                mode = str(raw_mode).upper()
                self.current_mode = mode
            else:
                mode = self.current_mode

            # Jika sistem dalam mode MANUAL, status pompa mengikuti kontrol manual pengguna
            if mode == "MANUAL":
                pump = self.current_pump

            # Normalisasi status tanah (mendukung DRY/OK dari ESP32 dan KERING/LEMBAB/BASAH)
            raw_status = data.get("status")
            if not raw_status or str(raw_status).upper() == "OK":
                status = self.analyzer.classify(moisture)
            elif str(raw_status).upper() == "DRY":
                status = "KERING"
            else:
                status = str(raw_status).upper()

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
            self.current_pump = pump.upper()
            self.current_mode = mode.upper()
            payload = json.dumps({"pump": self.current_pump, "mode": self.current_mode})
            self.client.publish(self.topic_command, payload)
            print(f"[COMMAND SENT] Ke {self.topic_command}: {payload}")
            return True
        except Exception as e:
            print(f"[COMMAND ERROR] Gagal kirim perintah: {e}")
            return False
