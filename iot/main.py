import network
import time
import ujson
from machine import Pin, ADC
from umqtt.simple import MQTTClient

# Gunakan potensiometer sebagai simulator sensor kelembapan tanah
USE_POTENTIOMETER = 1

SOIL_PIN = 35 if USE_POTENTIOMETER else 34

# Indikator LED
LED_DRY = 27
LED_OK = 25

# Pin Driver Stepper Motor A4988 (Simulator Pompa Air)
STEP_PIN = 18
DIR_PIN = 19
EN_PIN = 5

# Rentang ADC ESP32
RAW_DRY = 4095
RAW_WET = 0

# Ambang Batas Kelembapan (%)
DRY_THRESHOLD = 25
WET_RECOVER = 30

# Pengaturan Kecepatan Stepper
STEP_INTERVAL_US = 1500
STEP_PULSE_US = 10
PUMP_DIRECTION = 1

# Konfigurasi WiFi Wokwi
WIFI_SSID = "Wokwi-GUEST"
WIFI_PASS = ""

# Konfigurasi MQTT
MQTT_HOST = "broker.hivemq.com"
MQTT_PORT = 1883
MQTT_CLIENT_ID = "esp32-soil-fahri-001"

TOPIC_PUB = b"tri/kel4/soil/data"
TOPIC_SUB = b"tri/smartsoil/command"

# Inisialisasi Hardware
soil = ADC(Pin(SOIL_PIN))
soil.atten(ADC.ATTN_11DB)
soil.width(ADC.WIDTH_12BIT)

led_dry = Pin(LED_DRY, Pin.OUT)
led_ok = Pin(LED_OK, Pin.OUT)

step_pin = Pin(STEP_PIN, Pin.OUT)
dir_pin = Pin(DIR_PIN, Pin.OUT)
en_pin = Pin(EN_PIN, Pin.OUT)

dir_pin.value(PUMP_DIRECTION)
en_pin.value(1)  # 1 = Driver Disabled (Pompa Mati)

mqtt = None

# Status Sistem
is_dry = False
system_mode = "AUTO"       # "AUTO" atau "MANUAL"
manual_pump_state = False  # Status pompa saat mode MANUAL
raw_value = 0
moisture_pct = 0
steps_taken = 0

last_sample = time.ticks_ms()
last_publish = time.ticks_ms()
last_step_us = time.ticks_us()


def read_soil_raw():
    """Membaca nilai analog dari potensiometer / sensor dengan averaging."""
    total = 0
    for _ in range(10):
        total += soil.read()
        time.sleep_ms(2)
    return total // 10


def raw_to_percent(raw):
    """Mengonversi nilai ADC 0-4095 menjadi persentase kelembapan 0-100%."""
    moisture = (
        (RAW_DRY - raw) * 100
        // (RAW_DRY - RAW_WET)
    )
    return max(0, min(100, moisture))


def pump_enable(on):
    """Enable/disable driver A4988 (Active LOW: 0 = Nyala, 1 = Mati)."""
    en_pin.value(0 if on else 1)


def is_pump_running():
    """Mengecek apakah pompa seharusnya menyala berdasarkan mode aktif."""
    if system_mode == "MANUAL":
        return manual_pump_state
    else:
        return is_dry


def pump_run():
    """Menghasilkan pulsa step untuk memutar stepper motor (pompa)."""
    global steps_taken, last_step_us

    now = time.ticks_us()
    if time.ticks_diff(now, last_step_us) >= STEP_INTERVAL_US:
        last_step_us = now
        step_pin.value(1)
        time.sleep_us(STEP_PULSE_US)
        step_pin.value(0)
        steps_taken += 1


def connect_wifi():
    """Koneksi ke WiFi Wokwi."""
    wlan = network.WLAN(network.STA_IF)
    wlan.active(True)

    if wlan.isconnected():
        print("WiFi sudah terhubung:", wlan.ifconfig())
        return wlan

    print("Menghubungkan ke WiFi...")
    wlan.connect(WIFI_SSID, WIFI_PASS)

    while not wlan.isconnected():
        print("Menunggu WiFi...")
        time.sleep_ms(500)

    print("WiFi terhubung:", wlan.ifconfig())
    return wlan


def on_mqtt_command(topic, msg):
    """Callback ketika perintah kontrol diterima dari Web Dashboard."""
    global system_mode, manual_pump_state

    try:
        payload = ujson.loads(msg.decode("utf-8"))
        print("[COMMAND DITERIMA]", payload)

        if "mode" in payload:
            system_mode = payload["mode"].upper()
            print("Mode diubah menjadi:", system_mode)

        if "pump" in payload:
            pump_req = str(payload["pump"]).upper()
            manual_pump_state = (pump_req in ["ON", "TRUE", "1"])
            print("Perintah Pompa Manual:", manual_pump_state)

        # Segera update driver pompa
        pump_enable(is_pump_running())

    except Exception as e:
        print("[ERROR PARSING COMMAND]:", e)


def connect_mqtt():
    """Koneksi ke broker HiveMQ dan subscribe ke topik perintah."""
    global mqtt

    while True:
        try:
            print("Menghubungkan ke MQTT...")
            client = MQTTClient(
                MQTT_CLIENT_ID,
                MQTT_HOST,
                port=MQTT_PORT,
                keepalive=60
            )
            client.set_callback(on_mqtt_command)
            client.connect()
            client.subscribe(TOPIC_SUB)
            mqtt = client

            print("MQTT terhubung & subscribe ke:", TOPIC_SUB)
            return

        except OSError as e:
            print("MQTT gagal:", e)
            time.sleep(2)


def sample_sensor():
    """Membaca nilai sensor dan update status logika pompa & LED."""
    global raw_value, moisture_pct, is_dry

    raw_value = read_soil_raw()
    moisture_pct = raw_to_percent(raw_value)

    # Logika Histeresis
    if not is_dry and moisture_pct < DRY_THRESHOLD:
        is_dry = True
    elif is_dry and moisture_pct >= WET_RECOVER:
        is_dry = False

    # Indikator LED kondisi tanah
    led_dry.value(1 if is_dry else 0)
    led_ok.value(0 if is_dry else 1)

    # Aktifkan driver pompa jika diperlukan
    pump_active = is_pump_running()
    pump_enable(pump_active)

    status = "DRY" if is_dry else "OK"
    print(
        "Raw:", raw_value,
        "| Moisture:", str(moisture_pct) + "%",
        "| Status:", status,
        "| Mode:", system_mode,
        "| Pump:", "ON" if pump_active else "OFF",
        "| Steps:", steps_taken
    )


def publish_data():
    """Mengirim data pembacaan sensor dan status sistem ke MQTT Broker."""
    global mqtt

    if mqtt is None:
        return

    pump_active = is_pump_running()
    payload = {
        "moisture": moisture_pct,
        "raw": raw_value,
        "status": "DRY" if is_dry else "OK",
        "pump": "ON" if pump_active else "OFF",
        "mode": system_mode,
        "steps": steps_taken
    }

    try:
        message = ujson.dumps(payload).encode("utf-8")
        mqtt.publish(TOPIC_PUB, message)
        print("Publish berhasil:", message)

    except Exception as e:
        print("Publish gagal:", repr(e))
        try:
            mqtt.disconnect()
        except Exception:
            pass
        mqtt = None


def main():
    global last_sample, last_publish, mqtt

    wlan = connect_wifi()
    connect_mqtt()

    last_sample = time.ticks_ms()
    last_publish = time.ticks_ms()

    while True:
        if not wlan.isconnected():
            print("WiFi terputus")
            wlan = connect_wifi()
            mqtt = None

        if mqtt is None:
            connect_mqtt()

        # Periksa apakah ada pesan masuk dari dashboard (non-blocking)
        try:
            mqtt.check_msg()
        except Exception:
            pass

        now = time.ticks_ms()

        # Sampling sensor setiap 500 ms
        if time.ticks_diff(now, last_sample) >= 500:
            last_sample = now
            sample_sensor()

        # Putar stepper jika pompa sedang aktif
        if is_pump_running():
            pump_run()

        # Publish data setiap 5 detik
        if time.ticks_diff(now, last_publish) >= 5000:
            last_publish = now
            publish_data()

        time.sleep_ms(1)


try:
    main()

except KeyboardInterrupt:
    print("Program dihentikan")

finally:
    pump_enable(False)
    step_pin.value(0)
    led_dry.value(0)
    led_ok.value(0)

    if mqtt is not None:
        try:
            mqtt.disconnect()
        except Exception:
            pass
