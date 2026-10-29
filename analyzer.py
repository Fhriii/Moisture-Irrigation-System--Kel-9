# ==============================================================
# CLASS: SoilAnalyzer
# Mengimplementasikan konsep Pemrograman Berorientasi Objek (OOP)
# untuk analisis data dan klasifikasi kelembapan tanah
# ==============================================================

class SoilAnalyzer:
    def __init__(self, dry_threshold: float = 30.0, wet_threshold: float = 70.0):
        """
        Konstruktor untuk inisialisasi ambang batas kelembapan.
        - di bawah dry_threshold: KERING
        - antara dry_threshold dan wet_threshold: LEMBAB
        - di atas wet_threshold: BASAH
        """
        self.dry_threshold = dry_threshold
        self.wet_threshold = wet_threshold

    def classify(self, moisture: float) -> str:
        """Metode untuk menentukan kategori status tanah dari persentase kelembapan."""
        if moisture < self.dry_threshold:
            return "KERING"
        elif moisture <= self.wet_threshold:
            return "LEMBAB"
        else:
            return "BASAH"

    def calculate_statistics(self, readings: list[float]) -> dict:
        """
        Metode untuk menghitung agregasi statistik:
        rata-rata, nilai min, nilai max, dan tren (NAIK / TURUN / STABIL).
        """
        if not readings:
            return {
                "count": 0,
                "average": 0.0,
                "min": 0.0,
                "max": 0.0,
                "trend": "STABIL"
            }

        count = len(readings)
        avg_val = sum(readings) / count
        min_val = min(readings)
        max_val = max(readings)

        # Deteksi tren berdasarkan selisih data paling akhir vs data paling awal
        if count >= 2:
            diff = readings[-1] - readings[0]
            if diff > 1.5:
                trend = "NAIK"
            elif diff < -1.5:
                trend = "TURUN"
            else:
                trend = "STABIL"
        else:
            trend = "STABIL"

        return {
            "count": count,
            "average": round(avg_val, 2),
            "min": round(min_val, 2),
            "max": round(max_val, 2),
            "trend": trend
        }
