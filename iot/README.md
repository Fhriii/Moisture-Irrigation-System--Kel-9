# Menjalankan firmware ESP32 di Wokwi secara lokal

Folder ini adalah proyek simulator MicroPython tersendiri. `main.py` adalah firmware ESP32, sedangkan `diagram.json` berisi ESP32, potensiometer, LED, driver A4988, dan motor stepper. Firmware tetap menjalankan pembacaan sensor saat Wi-Fi atau MQTT belum tersambung; data dikirim ke broker saat koneksi tersedia.

## Persiapan satu kali

1. Pasang ekstensi **Wokwi for VS Code** dan Python.
2. Dari VS Code, buka folder `iot`, lalu instal ekstensi Wokwi dan minta lisensi melalui perintah **Wokwi: Request a new License**.
3. Unduh firmware MicroPython ESP32 dengan nama:
   `ESP32_GENERIC-20260824-v1.29.0.bin`
   dari [halaman unduhan firmware ESP32 MicroPython](https://micropython.org/download/ESP32_GENERIC/), lalu simpan tepat di folder `iot` ini. Nama berkas harus cocok dengan `firmware` di `wokwi.toml`.
4. Instal alat untuk berkomunikasi dengan MicroPython:

   ```powershell
   python -m pip install mpremote
   ```

## Menjalankan

1. Buka folder `iot` di VS Code.
2. Jalankan perintah **Wokwi: Start Simulator** dari Command Palette (`Ctrl+Shift+P`).
3. Pastikan tab simulator tetap terbuka dan aktif. Serial Monitor tersedia untuk melihat log.
4. Di terminal PowerShell pada folder `iot`, instal pustaka MQTT ke filesystem ESP32 simulasi:

   ```powershell
   python -m mpremote connect port:rfc2217://localhost:4000 mip install umqtt.simple
   ```

5. Jalankan firmware:

   ```powershell
   python -m mpremote connect port:rfc2217://localhost:4000 run main.py
   ```

   Untuk menghentikan program, tekan `Ctrl+C` di terminal yang menjalankan `mpremote`.

## Rangkaian dan uji

- Putar potensiometer untuk mengubah nilai ADC pada GPIO 35. Nilai awal di diagram adalah sekitar 50% kelembapan; di bawah 25% pompa menyala dan pada 30% atau lebih pompa mati kembali.
- LED merah menandakan kondisi kering, LED hijau menandakan kondisi normal.
- Motor stepper dipakai sebagai representasi pompa dan digerakkan melalui A4988.
- Wi-Fi simulasi memakai `Wokwi-GUEST` tanpa password. Data MQTT dipublikasikan ke `broker.hivemq.com:1883`, Client ID `esp32-soil-kel9-001`, topik `tri/kel9/soil/data`; perintah diterima di `tri/kel9/soil/command`.
- Jika paket `umqtt.simple` belum tersedia, firmware tetap membaca sensor dan mengendalikan LED/motor. Serial Monitor akan menampilkan pesan bahwa MQTT dinonaktifkan. Jalankan kembali perintah instalasi paket, lalu reset simulator.

Wokwi untuk VS Code memerlukan koneksi internet, ekstensi, dan lisensi Wokwi; simulasi tidak berjalan sepenuhnya offline.
