import network
import time
import ujson
from machine import Pin, ADC

try:
    from umqtt.simple import MQTTClient
except ImportError as e:
    MQTTClient = None
    print("MQTT dinonaktifkan; pasang umqtt.simple:", e)


SOIL_PIN = 35
LED_DRY = 27
LED_OK = 25
STEP_PIN = 18
DIR_PIN = 19
EN_PIN = 5

RAW_DRY = 4095
RAW_WET = 0
DRY_THRESHOLD = 25
WET_RECOVER = 30

STEP_INTERVAL_US = 1500
STEP_PULSE_US = 10
PUMP_DIRECTION = 1

WIFI_SSID = "Wokwi-GUEST"
WIFI_PASS = ""
WIFI_RETRY_MS = 5000

MQTT_HOST = "broker.hivemq.com"
MQTT_PORT = 1883
MQTT_CLIENT_ID = "esp32-soil-fahri-001"
MQTT_RETRY_MS = 5000
TOPIC_PUB = b"tri/kel4/soil/data"
TOPIC_SUB = b"tri/smartsoil/command"


soil = ADC(Pin(SOIL_PIN))
soil.atten(ADC.ATTN_11DB)
if hasattr(soil, "width"):
    soil.width(ADC.WIDTH_12BIT)

led_dry = Pin(LED_DRY, Pin.OUT)
led_ok = Pin(LED_OK, Pin.OUT)
step_pin = Pin(STEP_PIN, Pin.OUT)
dir_pin = Pin(DIR_PIN, Pin.OUT)
en_pin = Pin(EN_PIN, Pin.OUT)

dir_pin.value(PUMP_DIRECTION)
en_pin.value(1)

mqtt = None
is_dry = False
system_mode = "AUTO"
manual_pump_state = False
raw_value = 0
moisture_pct = 0
steps_taken = 0
last_step_us = time.ticks_us()


def read_soil_raw():
    total = 0
    for _ in range(10):
        total += soil.read()
        time.sleep_ms(2)
    return total // 10


def raw_to_percent(raw):
    moisture = (RAW_DRY - raw) * 100 // (RAW_DRY - RAW_WET)
    return max(0, min(100, moisture))


def pump_enable(on):
    en_pin.value(0 if on else 1)


def is_pump_running():
    if system_mode == "MANUAL":
        return manual_pump_state
    return is_dry


def pump_run():
    global steps_taken, last_step_us

    now = time.ticks_us()
    if time.ticks_diff(now, last_step_us) >= STEP_INTERVAL_US:
        last_step_us = now
        step_pin.value(1)
        time.sleep_us(STEP_PULSE_US)
        step_pin.value(0)
        steps_taken += 1


def on_mqtt_command(topic, msg):
    global system_mode, manual_pump_state

    try:
        payload = ujson.loads(msg.decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("Perintah MQTT harus berupa JSON object")

        mode = payload.get("mode", system_mode)
        if not isinstance(mode, str) or mode.upper() not in ("AUTO", "MANUAL"):
            raise ValueError("Mode harus AUTO atau MANUAL")

        system_mode = mode.upper()
        if "pump" in payload:
            manual_pump_state = str(payload["pump"]).upper() in (
                "ON", "TRUE", "1"
            )

        pump_enable(is_pump_running())
        print("[COMMAND DITERIMA]", payload)
        print("Mode:", system_mode, "| Pump:", "ON" if is_pump_running() else "OFF")
    except (ValueError, TypeError, KeyError) as e:
        print("[COMMAND MQTT TIDAK VALID]:", e)


def disconnect_mqtt():
    global mqtt

    if mqtt is not None:
        try:
            mqtt.disconnect()
        except OSError as e:
            print("Disconnect MQTT gagal:", e)
        mqtt = None


def connect_mqtt():
    global mqtt

    if MQTTClient is None:
        return

    client = None
    try:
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
        print("MQTT terhubung; subscribe:", TOPIC_SUB)
    except OSError as e:
        print("MQTT gagal, akan dicoba lagi:", e)
        if client is not None:
            try:
                client.disconnect()
            except OSError as disconnect_error:
                print("Disconnect MQTT gagal:", disconnect_error)
        mqtt = None


def sample_sensor():
    global raw_value, moisture_pct, is_dry

    raw_value = read_soil_raw()
    moisture_pct = raw_to_percent(raw_value)

    if not is_dry and moisture_pct < DRY_THRESHOLD:
        is_dry = True
    elif is_dry and moisture_pct >= WET_RECOVER:
        is_dry = False

    led_dry.value(1 if is_dry else 0)
    led_ok.value(0 if is_dry else 1)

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
    if mqtt is None:
        return

    payload = {
        "moisture": moisture_pct,
        "raw": raw_value,
        "status": "DRY" if is_dry else "OK",
        "pump": "ON" if is_pump_running() else "OFF",
        "mode": system_mode,
        "steps": steps_taken
    }

    try:
        message = ujson.dumps(payload).encode("utf-8")
        mqtt.publish(TOPIC_PUB, message)
        print("Publish berhasil:", message)
    except OSError as e:
        print("Publish gagal, koneksi MQTT akan dibuat ulang:", e)
        disconnect_mqtt()


def main():
    global last_step_us, mqtt

    wlan = network.WLAN(network.STA_IF)
    wlan.active(True)
    last_wifi_attempt = time.ticks_add(time.ticks_ms(), -WIFI_RETRY_MS)
    last_mqtt_attempt = time.ticks_add(time.ticks_ms(), -MQTT_RETRY_MS)
    last_sample = time.ticks_ms()
    last_publish = time.ticks_ms()
    last_step_us = time.ticks_us()

    if MQTTClient is None:
        print("Sensor tetap berjalan tanpa MQTT.")

    while True:
        now = time.ticks_ms()

        if not wlan.isconnected():
            disconnect_mqtt()
            if time.ticks_diff(now, last_wifi_attempt) >= WIFI_RETRY_MS:
                last_wifi_attempt = now
                print("Menghubungkan ke WiFi", WIFI_SSID)
                try:
                    wlan.connect(WIFI_SSID, WIFI_PASS)
                except OSError as e:
                    print("Permintaan koneksi WiFi gagal:", e)
        elif mqtt is None and MQTTClient is not None:
            if time.ticks_diff(now, last_mqtt_attempt) >= MQTT_RETRY_MS:
                last_mqtt_attempt = now
                print("Menghubungkan ke MQTT...")
                connect_mqtt()

        if mqtt is not None:
            try:
                mqtt.check_msg()
            except OSError as e:
                print("Koneksi MQTT terputus:", e)
                disconnect_mqtt()

        now = time.ticks_ms()
        if time.ticks_diff(now, last_sample) >= 500:
            last_sample = now
            sample_sensor()

        if is_pump_running():
            pump_run()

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
    disconnect_mqtt()
