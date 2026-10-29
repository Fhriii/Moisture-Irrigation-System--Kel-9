// ==========================================
// KONFIGURASI MQTT WEBSOCKET & TOPIK
// ==========================================
const MQTT_BROKER_WS = "wss://broker.hivemq.com:8884/mqtt"; // Secure WebSocket HiveMQ
const TOPIC_DATA = "tri/smartsoil/data";
const TOPIC_COMMAND = "tri/smartsoil/command";

// State Sistem
let currentMode = "AUTO";
let currentPump = "OFF";
let historyChart = null;
let mqttClient = null;

// ==========================================
// 1. KONEKSI MQTT LEWAT BROWSER (MQTT.JS)
// ==========================================
function connectMqtt() {
  const badge = document.getElementById("mqtt-badge");
  
  // Buat Client ID acak untuk session browser
  const clientId = "WebClient_" + Math.random().toString(16).substr(2, 8);
  mqttClient = mqtt.connect(MQTT_BROKER_WS, { clientId: clientId });

  mqttClient.on("connect", () => {
    badge.textContent = "MQTT: Terhubung";
    badge.className = "badge badge-connected";
    console.log("[MQTT Web] Terhubung. Menyimak topik:", TOPIC_DATA);
    mqttClient.subscribe(TOPIC_DATA);
  });

  mqttClient.on("message", (topic, message) => {
    try {
      const data = JSON.parse(message.toString());
      updateRealtimeUI(data);
    } catch (e) {
      console.error("[MQTT Parse Error]", e);
    }
  });

  mqttClient.on("close", () => {
    badge.textContent = "MQTT: Terputus";
    badge.className = "badge badge-disconnected";
  });
}

// ==========================================
// 2. UPDATE UI REALTIME SAAT DATA MASUK
// ==========================================
function updateRealtimeUI(data) {
  const moisture = parseFloat(data.moisture || 0);
  const status = (data.status || classifySoil(moisture)).toUpperCase();
  const pump = (data.pump || "OFF").toUpperCase();
  const mode = (data.mode || "AUTO").toUpperCase();

  currentMode = mode;
  currentPump = pump;

  // 1. Tampilkan Nilai Kelembapan
  document.getElementById("moisture-val").textContent = moisture.toFixed(1);
  const bar = document.getElementById("moisture-bar");
  bar.style.width = Math.min(100, Math.max(0, moisture)) + "%";

  // 2. Badge Status Tanah
  const statusBadge = document.getElementById("soil-status-badge");
  statusBadge.textContent = status;
  if (status === "KERING") {
    statusBadge.className = "badge badge-kering";
    bar.style.backgroundColor = "var(--status-kering)";
  } else if (status === "LEMBAB") {
    statusBadge.className = "badge badge-lembab";
    bar.style.backgroundColor = "var(--status-lembab)";
  } else {
    statusBadge.className = "badge badge-basah";
    bar.style.backgroundColor = "var(--status-basah)";
  }

  // 3. Status Pompa & Mode
  const pumpBadge = document.getElementById("pump-badge");
  pumpBadge.textContent = pump;
  pumpBadge.className = pump === "ON" ? "badge badge-on" : "badge badge-off";

  const modeBadge = document.getElementById("mode-badge");
  modeBadge.textContent = mode;

  // 4. Update Timestamp Terakhir
  const now = new Date();
  document.getElementById("last-update").textContent = now.toLocaleTimeString();

  // 5. Update Status Tombol Kontrol
  updateControlButtons();

  // 6. Masukkan titik baru ke Chart.js secara dinamis
  if (historyChart) {
    const timeLabel = now.toLocaleTimeString();
    historyChart.data.labels.push(timeLabel);
    historyChart.data.datasets[0].data.push(moisture);

    // Batasi maksimum 25 titik terakhir agar grafik tetap rapi
    if (historyChart.data.labels.length > 25) {
      historyChart.data.labels.shift();
      historyChart.data.datasets[0].data.shift();
    }
    historyChart.update();
  }
}

// Helper klasifikasi di frontend
function classifySoil(val) {
  if (val < 30) return "KERING";
  if (val <= 70) return "LEMBAB";
  return "BASAH";
}

function updateControlButtons() {
  const btnMode = document.getElementById("btn-toggle-mode");
  const btnSiram = document.getElementById("btn-siram");
  const hint = document.getElementById("control-hint");

  if (currentMode === "MANUAL") {
    btnMode.textContent = "Ubah ke AUTO";
    btnSiram.disabled = false;
    btnSiram.textContent = currentPump === "ON" ? "Matikan Pompa" : "Nyalakan Pompa";
    hint.textContent = "*Mode MANUAL aktif. Anda memegang kendali penuh atas pompa.";
  } else {
    btnMode.textContent = "Ubah ke MANUAL";
    btnSiram.disabled = true;
    btnSiram.textContent = "Nyalakan Pompa";
    hint.textContent = "*Mode AUTO aktif. Pompa dikendalikan otomatis oleh ESP32.";
  }
}

// ==========================================
// 3. PENGIRIMAN PERINTAH KONTROL KE ESP32
// ==========================================
function toggleMode() {
  const newMode = currentMode === "AUTO" ? "MANUAL" : "AUTO";
  sendControlCommand(currentPump, newMode);
}

function togglePump() {
  if (currentMode !== "MANUAL") return;
  const newPump = currentPump === "ON" ? "OFF" : "ON";
  sendControlCommand(newPump, currentMode);
}

async function sendControlCommand(pump, mode) {
  try {
    const res = await fetch("/api/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pump: pump, mode: mode })
    });
    const result = await res.json();
    console.log("[Command Sent via API]", result);
  } catch (err) {
    console.error("Gagal mengirim perintah:", err);
  }
}

// ==========================================
// 4. PEMANGGILAN REST API UNTUK RIWAYAT & STATS
// ==========================================
async function loadHistory() {
  try {
    const res = await fetch("/api/history?limit=30");
    const data = await res.json();

    const labels = data.map(d => d.timestamp.split(" ")[1]); // Jam:Menit:Detik
    const values = data.map(d => d.moisture);

    renderChart(labels, values);
  } catch (err) {
    console.error("Gagal memuat history:", err);
  }
}

function renderChart(labels, values) {
  const ctx = document.getElementById("historyChart").getContext("2d");
  if (historyChart) {
    historyChart.destroy();
  }

  historyChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [{
        label: "Kelembapan Tanah (%)",
        data: values,
        borderColor: "#2d6a4f",
        backgroundColor: "rgba(82, 183, 136, 0.15)",
        fill: true,
        tension: 0.3,
        pointRadius: 3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          min: 0,
          max: 100,
          title: { display: true, text: "Kelembapan (%)" }
        }
      }
    }
  });
}

async function loadStats() {
  try {
    const res = await fetch("/api/stats");
    const s = await res.json();

    document.getElementById("stat-avg").textContent = s.average + " %";
    document.getElementById("stat-min").textContent = s.min + " %";
    document.getElementById("stat-max").textContent = s.max + " %";
    document.getElementById("stat-trend").textContent = s.trend;
  } catch (err) {
    console.error("Gagal memuat statistik:", err);
  }
}

async function loadWatering() {
  try {
    const res = await fetch("/api/watering");
    const list = await res.json();

    const tbody = document.getElementById("watering-table-body");
    if (!list || list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" class="text-center">Belum ada aktivitas penyiraman</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(item => `
      <tr>
        <td>${item.timestamp}</td>
        <td><strong>${item.trigger}</strong></td>
        <td>${item.moisture_saat_itu}%</td>
      </tr>
    `).join("");
  } catch (err) {
    console.error("Gagal memuat log penyiraman:", err);
  }
}

// Inisialisasi awal saat halaman selesai dimuat
window.addEventListener("DOMContentLoaded", () => {
  connectMqtt();
  loadHistory();
  loadStats();
  loadWatering();

  // Polling data berkala untuk log penyiraman dan statistik
  setInterval(loadStats, 5000);
  setInterval(loadWatering, 5000);
});
