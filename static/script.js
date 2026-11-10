// ==========================================
// KONFIGURASI MQTT WEBSOCKET & TOPIK
// ==========================================
const MQTT_BROKER_WS = "wss://broker.hivemq.com:8884/mqtt"; // Secure WebSocket HiveMQ
const TOPIC_DATA = "tri/kel4/soil/data";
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
      console.log("[MQTT Pesan Diterima]", data);
      updateRealtimeUI(data);
    } catch (e) {
      console.error("[MQTT Parse Error]", e);
    }
  });

  mqttClient.on("close", () => {
    badge.textContent = "MQTT: Terputus";
    badge.className = "badge badge-disconnected";
  });

  mqttClient.on("error", (err) => {
    console.warn("[MQTT Web Error]", err);
    badge.textContent = "MQTT: Terputus";
    badge.className = "badge badge-disconnected";
  });
}

// ==========================================
// 2. UPDATE UI REALTIME SAAT DATA MASUK
// ==========================================
function updateRealtimeUI(data) {
  if (!data) return;

  // 1. Parsing Nilai Kelembapan
  let rawMoisture = data.moisture !== undefined ? data.moisture : data.moisture_saat_itu;
  const moisture = parseFloat(rawMoisture || 0);

  // 2. Normalisasi Status Pompa (bisa boolean atau string)
  let pump = "OFF";
  if (typeof data.pump === "boolean") {
    pump = data.pump ? "ON" : "OFF";
  } else if (data.pump !== undefined && data.pump !== null) {
    const pStr = String(data.pump).toUpperCase();
    pump = (pStr === "ON" || pStr === "TRUE" || pStr === "1") ? "ON" : "OFF";
  }

  // 3. Normalisasi Mode Sistem
  // Hanya ubah mode jika data.mode didefinisikan secara eksplisit
  if (data.mode) {
    currentMode = String(data.mode).toUpperCase();
  }

  // 4. Update Status Pompa
  // Jika sedang mode MANUAL, jangan biarkan pembacaan otomatis sensor mereset pompa
  if (currentMode !== "MANUAL") {
    currentPump = pump;
  } else if (data.mode === "MANUAL" && data.pump !== undefined) {
    currentPump = pump;
  }

  // 5. Normalisasi Status Tanah (DRY, OK, KERING, LEMBAB, BASAH)
  let status = "";
  if (data.status) {
    const sStr = String(data.status).toUpperCase();
    if (sStr === "DRY") {
      status = "KERING";
    } else if (sStr === "OK") {
      status = classifySoil(moisture);
    } else {
      status = sStr;
    }
  } else {
    status = classifySoil(moisture);
  }

  // Tampilkan Nilai Kelembapan
  const valElem = document.getElementById("moisture-val");
  if (valElem) {
    valElem.textContent = moisture.toFixed(1);
  }

  const bar = document.getElementById("moisture-bar");
  if (bar) {
    const pct = Math.min(100, Math.max(0, moisture));
    bar.style.width = pct + "%";
  }

  // Badge Status Tanah
  const statusBadge = document.getElementById("soil-status-badge");
  if (statusBadge) {
    statusBadge.textContent = status;
    if (status === "KERING") {
      statusBadge.className = "badge badge-kering";
      if (bar) bar.style.backgroundColor = "var(--status-kering)";
    } else if (status === "LEMBAB") {
      statusBadge.className = "badge badge-lembab";
      if (bar) bar.style.backgroundColor = "var(--status-lembab)";
    } else {
      statusBadge.className = "badge badge-basah";
      if (bar) bar.style.backgroundColor = "var(--status-basah)";
    }
  }

  // Status Pompa & Mode
  const pumpBadge = document.getElementById("pump-badge");
  if (pumpBadge) {
    pumpBadge.textContent = pump;
    pumpBadge.className = pump === "ON" ? "badge badge-on" : "badge badge-off";
  }

  const modeBadge = document.getElementById("mode-badge");
  if (modeBadge) {
    modeBadge.textContent = mode;
  }

  // Update Timestamp Terakhir
  const now = new Date();
  const lastUpdateElem = document.getElementById("last-update");
  if (lastUpdateElem) {
    lastUpdateElem.textContent = data.timestamp ? data.timestamp.split(" ")[1] || data.timestamp : now.toLocaleTimeString();
  }

  // Update Tombol Kontrol
  updateControlButtons();

  // Masukkan titik baru ke Chart.js secara dinamis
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

  if (!btnMode || !btnSiram) return;

  if (currentMode === "MANUAL") {
    btnMode.textContent = "Ubah ke AUTO";
    btnSiram.disabled = false;
    btnSiram.textContent = currentPump === "ON" ? "Matikan Pompa" : "Nyalakan Pompa";
    if (hint) hint.textContent = "*Mode MANUAL aktif. Anda memegang kendali penuh atas pompa.";
  } else {
    btnMode.textContent = "Ubah ke MANUAL";
    btnSiram.disabled = true;
    btnSiram.textContent = "Nyalakan Pompa";
    if (hint) hint.textContent = "*Mode AUTO aktif. Pompa dikendalikan otomatis oleh ESP32.";
  }
}

// ==========================================
// 3. PENGIRIMAN PERINTAH KONTROL KE ESP32
// ==========================================
function toggleMode() {
  const newMode = currentMode === "AUTO" ? "MANUAL" : "AUTO";
  currentMode = newMode;

  const modeBadge = document.getElementById("mode-badge");
  if (modeBadge) {
    modeBadge.textContent = newMode;
  }

  updateControlButtons();
  sendControlCommand(currentPump, newMode);
}

function togglePump() {
  if (currentMode !== "MANUAL") return;
  const newPump = currentPump === "ON" ? "OFF" : "ON";
  currentPump = newPump;

  const pumpBadge = document.getElementById("pump-badge");
  if (pumpBadge) {
    pumpBadge.textContent = newPump;
    pumpBadge.className = newPump === "ON" ? "badge badge-on" : "badge badge-off";
  }

  updateControlButtons();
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

    // Segera muat ulang tabel log penyiraman jika aksi menyalakan pompa dilakukan
    loadWatering();
  } catch (err) {
    console.error("Gagal mengirim perintah:", err);
  }
}

// ==========================================
// 4. PEMANGGILAN REST API UNTUK DATA TERBARU, RIWAYAT & STATS
// ==========================================
async function loadLatest() {
  try {
    const res = await fetch("/api/latest");
    const data = await res.json();
    if (data && data.status !== "NO_DATA") {
      updateRealtimeUI(data);
    }
  } catch (err) {
    console.error("Gagal memuat data terbaru:", err);
  }
}

async function loadHistory() {
  try {
    const res = await fetch("/api/history?limit=30");
    const data = await res.json();

    const labels = data.map(d => d.timestamp ? d.timestamp.split(" ")[1] : "");
    const values = data.map(d => d.moisture);

    renderChart(labels, values);
  } catch (err) {
    console.error("Gagal memuat history:", err);
  }
}

function renderChart(labels, values) {
  const chartElem = document.getElementById("historyChart");
  if (!chartElem) return;
  const ctx = chartElem.getContext("2d");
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

    const avgElem = document.getElementById("stat-avg");
    const minElem = document.getElementById("stat-min");
    const maxElem = document.getElementById("stat-max");
    const trendElem = document.getElementById("stat-trend");

    if (avgElem) avgElem.textContent = s.average + " %";
    if (minElem) minElem.textContent = s.min + " %";
    if (maxElem) maxElem.textContent = s.max + " %";
    if (trendElem) trendElem.textContent = s.trend;
  } catch (err) {
    console.error("Gagal memuat statistik:", err);
  }
}

async function loadWatering() {
  try {
    const res = await fetch("/api/watering");
    const list = await res.json();

    const tbody = document.getElementById("watering-table-body");
    if (!tbody) return;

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
  loadLatest();    // Muat data terakhir dari database SQLite langsung
  loadHistory();
  loadStats();
  loadWatering();

  // Polling data berkala untuk sinkronisasi jika WebSocket ada kendala
  setInterval(loadLatest, 3000);
  setInterval(loadStats, 5000);
  setInterval(loadWatering, 5000);
});
