import sqlite3
from datetime import datetime

# ==============================================================
# CLASS: DatabaseManager
# Mengelola koneksi, inisialisasi tabel, dan query database SQLite
# ==============================================================

class DatabaseManager:
    def __init__(self, db_file: str = "smart_soil.db"):
        """Inisialisasi nama file database dan memastikan tabel tersedia."""
        self.db_file = db_file
        self.init_db()

    def get_connection(self):
        """Membuka koneksi ke SQLite dengan akses dictionary per kolom."""
        conn = sqlite3.connect(self.db_file)
        conn.row_factory = sqlite3.Row
        return conn

    def init_db(self):
        """Membuat tabel sensor_log dan watering_log jika belum ada."""
        conn = self.get_connection()
        cursor = conn.cursor()

        # 1. Tabel log berkala pembacaan sensor
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sensor_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                moisture REAL NOT NULL,
                status TEXT NOT NULL,
                pump TEXT NOT NULL,
                mode TEXT NOT NULL
            )
        """)

        # 2. Tabel log riwayat saat pompa menyiram (transisi OFF -> ON)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS watering_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                trigger TEXT NOT NULL,
                moisture_saat_itu REAL NOT NULL
            )
        """)

        conn.commit()
        conn.close()

    def get_last_pump_status(self) -> str:
        """Mengambil status pompa terakhir dari riwayat sensor."""
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT pump FROM sensor_log ORDER BY id DESC LIMIT 1")
        row = cursor.fetchone()
        conn.close()
        return row["pump"] if row else "OFF"

    def insert_watering_log(self, trigger: str, moisture: float):
        """Menyimpan data riwayat aktivitas penyiraman secara manual/langsung."""
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO watering_log (timestamp, trigger, moisture_saat_itu)
            VALUES (?, ?, ?)
        """, (now_str, trigger, moisture))
        conn.commit()
        conn.close()

    def insert_sensor_log(self, moisture: float, status: str, pump: str, mode: str):
        """
        Menyimpan data pembacaan sensor dan mencatat log penyiraman otomatis
        ketika status pompa berubah dari OFF ke ON pada mode AUTO.
        """
        last_pump = self.get_last_pump_status()
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        conn = self.get_connection()
        cursor = conn.cursor()

        # Simpan pembacaan sensor berkala
        cursor.execute("""
            INSERT INTO sensor_log (timestamp, moisture, status, pump, mode)
            VALUES (?, ?, ?, ?, ?)
        """, (now_str, moisture, status, pump, mode))

        # Jika penyiraman otomatis terjadi pada mode AUTO (transisi OFF -> ON)
        if last_pump == "OFF" and pump == "ON" and mode == "AUTO":
            trigger = "Penyiraman Otomatis (Tanah Kering)"
            cursor.execute("""
                INSERT INTO watering_log (timestamp, trigger, moisture_saat_itu)
                VALUES (?, ?, ?)
            """, (now_str, trigger, moisture))

        conn.commit()
        conn.close()

    def fetch_latest(self):
        """Mengambil 1 data pembacaan sensor paling baru."""
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sensor_log ORDER BY id DESC LIMIT 1")
        row = cursor.fetchone()
        conn.close()
        return dict(row) if row else None

    def fetch_history(self, limit: int = 50):
        """Mengambil data riwayat kelembapan tanah (kronologis)."""
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sensor_log ORDER BY id DESC LIMIT ?", (limit,))
        rows = cursor.fetchall()
        conn.close()
        return [dict(r) for r in reversed(rows)]

    def fetch_watering(self, limit: int = 20):
        """Mengambil data riwayat aksi penyiraman."""
        conn = self.get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM watering_log ORDER BY id DESC LIMIT ?", (limit,))
        rows = cursor.fetchall()
        conn.close()
        return [dict(r) for r in rows]
