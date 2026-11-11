from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import os

from config import MQTT_BROKER, MQTT_TCP_PORT, TOPIC_DATA, TOPIC_COMMAND, DATABASE_FILE
from database import DatabaseManager
from analyzer import SoilAnalyzer
from mqtt_client import MQTTHandler

# Mengapa FastAPI?
# FastAPI dipilih karena kodenya ringkas, performanya tinggi, otomatis menyediakan
# dokumentasi interaktif Swagger di URL /docs, dan sangat rapi untuk arsitektur berbasis Class.
app = FastAPI(title="Smart Soil Watering System")

# ==============================================================
# INSTANSIASI OBJEK DARI CLASS-CLASS OOP
# ==============================================================
db = DatabaseManager(DATABASE_FILE)
analyzer = SoilAnalyzer(dry_threshold=30.0, wet_threshold=70.0)
mqtt_handler = MQTTHandler(MQTT_BROKER, MQTT_TCP_PORT, TOPIC_DATA, TOPIC_COMMAND, db, analyzer)

@app.on_event("startup")
def startup_event():
    """Memulai background MQTT subscriber saat server FastAPI aktif."""
    mqtt_handler.start()

# Model schema untuk request perintah kontrol
class CommandRequest(BaseModel):
    pump: str   # "ON" atau "OFF"
    mode: str   # "AUTO" atau "MANUAL"

# ================= REST API =================

@app.get("/api/latest")
def get_latest():
    """Mengambil 1 data pembacaan sensor terbaru dari database beserta state kontrol aktif."""
    data = db.fetch_latest()
    if not data:
        return {"status": "NO_DATA", "message": "Belum ada data sensor dari ESP32"}

    # Pastikan status mode dan pompa mengikuti state kontrol aktif sistem
    data["mode"] = mqtt_handler.current_mode
    if mqtt_handler.current_mode == "MANUAL":
        data["pump"] = mqtt_handler.current_pump

    return data

@app.get("/api/history")
def get_history(limit: int = 50):
    """Mengambil riwayat data kelembapan tanah untuk grafik."""
    return db.fetch_history(limit)

@app.get("/api/watering")
def get_watering():
    """Mengambil riwayat log penyiraman pompa."""
    return db.fetch_watering()

@app.get("/api/stats")
def get_stats():
    """Menghitung agregasi statistik data menggunakan Class SoilAnalyzer."""
    history = db.fetch_history(limit=100)
    readings = [row["moisture"] for row in history]
    stats = analyzer.calculate_statistics(readings)
    return stats

@app.post("/api/command")
def post_command(req: CommandRequest):
    """Mengirim perintah kontrol manual ke ESP32 melalui Class MQTTHandler."""
    success = mqtt_handler.send_command(req.pump, req.mode)

    # Jika aksi manual menyalakan pompa, langsung catat ke riwayat penyiraman
    if req.pump.upper() == "ON" and req.mode.upper() == "MANUAL":
        latest = db.fetch_latest()
        moisture = latest["moisture"] if latest else 0.0
        db.insert_watering_log("Penyiraman Manual (Web Dashboard)", moisture)

    return {"success": success, "sent": req.dict()}

# Sajikan file frontend statis
if os.path.exists("static"):
    app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def serve_home():
    """Menyajikan halaman dashboard web utama."""
    return FileResponse("static/index.html")
