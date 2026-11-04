
import network
import time
import ujson
from machine import Pin, ADC
from umqtt.simple import MQTTClient


USE_POTENTIOMETER = 1

SOIL_PIN = 35 if USE_POTENTIOMETER else 34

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



MQTT_HOST = "broker.hivemq.com"
MQTT_PORT = 1883
MQTT_CLIENT_ID = "esp32-soil-fahri-001"

TOPIC_PUB = b"tri/kel4/soil/data"

soil = ADC(Pin(SOIL_PIN))
soil.atten(ADC.ATTN_11DB)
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
raw_value = 0
moisture_pct = 0
steps_taken = 0

last_sample = time.ticks_ms()
last_publish = time.ticks_ms()
last_step_us = time.ticks_us()


def read_soil_raw():
    total = 0

    for _ in range(10):
        total += soil.read()
        time.sleep_ms(2)

    return total // 10


def raw_to_percent(raw):
   
    moisture = (
        (RAW_DRY - raw) * 100
        // (RAW_DRY - RAW_WET)
    )

    return max(0, min(100, moisture))


def pump_enable(on):
    en_pin.value(0 if on else 1)


def pump_run():
    global steps_taken, last_step_us

    now = time.ticks_us()

    if time.ticks_diff(now, last_step_us) >= STEP_INTERVAL_US:
        last_step_us = now

        step_pin.value(1)
        time.sleep_us(STEP_PULSE_US)
        step_pin.value(0)

        steps_taken += 1

def connect_wifi():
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



def connect_mqtt():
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

            client.connect()
            mqtt = client

            print("MQTT terhubung")
            return

        except OSError as e:
            print("MQTT gagal:", e)
            time.sleep(2)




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

    pump_enable(is_dry)

    status = "DRY" if is_dry else "OK"

    print(
        "Raw:", raw_value,
        "| Moisture:", str(moisture_pct) + "%",
        "| Status:", status,
        "| Steps:", steps_taken
    )



def publish_data():
    global mqtt

    if mqtt is None:
        return

    payload = {
        "moisture": moisture_pct,
        "raw": raw_value,
        "status": "DRY" if is_dry else "OK",
        "pump": is_dry,
        "steps": steps_taken
    }

    try:
        message = ujson.dumps(payload).encode("utf-8")

        print("Broker:", MQTT_HOST)
        print("Topic:", TOPIC_PUB)
        print("Payload:", message)

        mqtt.publish(TOPIC_PUB, message)

        print("Publish selesai")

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

        now = time.ticks_ms()

        if time.ticks_diff(now, last_sample) >= 500:
            last_sample = now
            sample_sensor()

        if is_dry:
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

    if mqtt is not None:
        try:
            mqtt.disconnect()
        except Exception:
            pass
