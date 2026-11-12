// ==========================================
// KONFIGURASI MQTT WEBSOCKET & TOPIK
// ==========================================
const MQTT_BROKER_WS = "wss://broker.hivemq.com:8884/mqtt"; // Secure WebSocket HiveMQ
const TOPIC_DATA = "tri/kel9/soil/data";
const TOPIC_COMMAND = "tri/kel9/soil/command";

// State Sistem
let currentMode = "AUTO";
let currentPump = "OFF";
let historyChart = null;
let mqttClient = null;
let rawWateringData = [];

// ==========================================
// 1. KONEKSI MQTT LEWAT BROWSER (MQTT.JS)
// ==========================================
function connectMqtt() {
  const badge = document.getElementById("mqtt-badge");
  
  // Buat Client ID acak untuk session browser
  const clientId = "WebClient_" + Math.random().toString(16).substr(2, 8);
  mqttClient = mqtt.connect(MQTT_BROKER_WS, { clientId: clientId });

  mqttClient.on("connect", () => {
    if (badge) {
      badge.textContent = "MQTT: Terhubung";
      badge.className = "badge badge-connected";
    }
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
    if (badge) {
      badge.textContent = "MQTT: Terputus";
      badge.className = "badge badge-disconnected";
    }
  });

  mqttClient.on("error", (err) => {
    console.warn("[MQTT Web Error]", err);
    if (badge) {
      badge.textContent = "MQTT: Terputus";
      badge.className = "badge badge-disconnected";
    }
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
  if (data.mode) {
    currentMode = String(data.mode).toUpperCase();
  }

  // 4. Update Status Pompa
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

  // Tampilkan Nilai Kelembapan Utama
  const valElem = document.getElementById("moisture-val");
  if (valElem) {
    valElem.textContent = moisture.toFixed(1);
  }

  // Pill Subheader & Card Footer Kelembapan
  const pillMoisture = document.getElementById("pill-moisture");
  if (pillMoisture) {
    pillMoisture.textContent = moisture.toFixed(0) + "%";
  }
  const cardMoistureText = document.getElementById("card-metric-moisture");
  if (cardMoistureText) {
    cardMoistureText.textContent = moisture.toFixed(0) + "%";
  }

  // Bar Progress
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

  // Status Pompa & Mode di Berbagai Komponen
  const pumpBadge = document.getElementById("pump-badge");
  if (pumpBadge) {
    pumpBadge.textContent = currentPump;
    pumpBadge.className = currentPump === "ON" ? "badge badge-on" : "badge badge-off";
  }
  const pumpBadgeCtrl = document.getElementById("pump-badge-ctrl");
  if (pumpBadgeCtrl) {
    pumpBadgeCtrl.textContent = currentPump;
    pumpBadgeCtrl.className = currentPump === "ON" ? "metric-val-dark badge-on-text" : "metric-val-dark badge-off-text";
  }
  const pillPump = document.getElementById("pill-pump");
  if (pillPump) {
    pillPump.textContent = currentPump;
  }

  const modeBadge = document.getElementById("mode-badge");
  if (modeBadge) {
    modeBadge.textContent = currentMode;
    modeBadge.className = "badge badge-neutral";
  }
  const modeBadgeCtrl = document.getElementById("mode-badge-ctrl");
  if (modeBadgeCtrl) {
    modeBadgeCtrl.textContent = currentMode;
  }
  const pillMode = document.getElementById("pill-mode");
  if (pillMode) {
    pillMode.textContent = currentMode;
  }

  // Update Timestamp Terakhir
  const now = new Date();
  const timeStr = data.timestamp ? (data.timestamp.split(" ")[1] || data.timestamp) : now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const lastUpdateElem = document.getElementById("last-update");
  if (lastUpdateElem) {
    lastUpdateElem.textContent = timeStr;
  }
  const lastUpdateDevice = document.getElementById("last-update-device");
  if (lastUpdateDevice) {
    lastUpdateDevice.textContent = timeStr;
  }

  // Update Tombol Kontrol
  updateControlButtons();

  // Masukkan titik baru ke Chart.js secara dinamis
  if (historyChart) {
    const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    historyChart.data.labels.push(timeLabel);
    historyChart.data.datasets[0].data.push(moisture);

    // Batasi maksimum 25 titik terakhir agar grafik tetap rapi
    if (historyChart.data.labels.length > 25) {
      historyChart.data.labels.shift();
      historyChart.data.datasets[0].data.shift();
    }
    historyChart.update();
  } else {
    // Jika historyChart belum terinisialisasi saat MQTT pertama kali masuk, inisialisasi sekarang
    renderChart([now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })], [moisture]);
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
    if (hint) hint.textContent = "*Mode MANUAL aktif. Kendali pompa sepenuhnya di tangan Anda.";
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
  const modeBadgeCtrl = document.getElementById("mode-badge-ctrl");
  if (modeBadgeCtrl) {
    modeBadgeCtrl.textContent = newMode;
  }
  const pillMode = document.getElementById("pill-mode");
  if (pillMode) {
    pillMode.textContent = newMode;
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
  const pumpBadgeCtrl = document.getElementById("pump-badge-ctrl");
  if (pumpBadgeCtrl) {
    pumpBadgeCtrl.textContent = newPump;
    pumpBadgeCtrl.className = newPump === "ON" ? "metric-val-dark badge-on-text" : "metric-val-dark badge-off-text";
  }
  const pillPump = document.getElementById("pill-pump");
  if (pillPump) {
    pillPump.textContent = newPump;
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
// 4. PEMANGGILAN REST API & STATISTIK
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

    if (Array.isArray(data) && data.length > 0) {
      const labels = data.map(d => d.timestamp ? (d.timestamp.split(" ")[1] || d.timestamp) : "");
      const values = data.map(d => parseFloat(d.moisture) || 0);
      renderChart(labels, values);
    } else {
      console.log("[loadHistory] Belum ada data riwayat dari backend, inisialisasi grafik kosong.");
      renderChart([], []);
    }
  } catch (err) {
    console.error("Gagal memuat history:", err);
    if (!historyChart) {
      renderChart([], []);
    }
  }
}

function renderChart(labels, values) {
  const chartElem = document.getElementById("historyChart");
  if (!chartElem) {
    console.warn("[renderChart] Element #historyChart tidak ditemukan!");
    return;
  }
  const ctx = chartElem.getContext("2d");
  if (historyChart) {
    try {
      historyChart.destroy();
    } catch (e) {
      console.warn("Error saat destroy historyChart:", e);
    }
  }

  // Buat gradient area fill halus modern
  const gradient = ctx.createLinearGradient(0, 0, 0, 260);
  gradient.addColorStop(0, "rgba(16, 185, 129, 0.35)");
  gradient.addColorStop(1, "rgba(16, 185, 129, 0.0)");

  historyChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels || [],
      datasets: [{
        label: "Kelembapan Tanah (%)",
        data: values || [],
        borderColor: "#10b981",
        backgroundColor: gradient,
        borderWidth: 2.5,
        fill: true,
        tension: 0.4,
        pointRadius: (values && values.length > 0) ? 3 : 0,
        pointBackgroundColor: "#ffffff",
        pointBorderColor: "#10b981",
        pointBorderWidth: 2,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: "#10b981",
        pointHoverBorderColor: "#ffffff"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: "#0d1216",
          titleColor: "#94a3b8",
          bodyColor: "#10b981",
          borderColor: "#1e2933",
          borderWidth: 1,
          padding: 10,
          cornerRadius: 10,
          displayColors: false,
          callbacks: {
            label: function(context) {
              return "Kelembapan: " + context.parsed.y + "%";
            }
          }
        }
      },
      scales: {
        x: {
          grid: {
            display: false,
            drawBorder: false
          },
          ticks: {
            color: "#94a3b8",
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 10 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 7
          }
        },
        y: {
          min: 0,
          max: 100,
          grid: {
            color: "rgba(0, 0, 0, 0.04)",
            borderDash: [5, 5],
            drawBorder: false
          },
          ticks: {
            stepSize: 20,
            color: "#94a3b8",
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 10 },
            callback: function(val) {
              return val + "%";
            }
          }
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

    // Sinkronkan Pill Subheader
    const pillAvg = document.getElementById("pill-avg");
    if (pillAvg) pillAvg.textContent = s.average + "%";

    const pillMinMax = document.getElementById("pill-minmax");
    if (pillMinMax) pillMinMax.textContent = s.min + "/" + s.max + "%";

    // Update tinggi bar grafis dinamis di Card 2
    animateVerticalBars(s.min, s.average, s.max);
  } catch (err) {
    console.error("Gagal memuat statistik:", err);
  }
}

function animateVerticalBars(min, avg, max) {
  const b1 = document.getElementById("vbar-1");
  const b2 = document.getElementById("vbar-2");
  const b3 = document.getElementById("vbar-3");
  const b4 = document.getElementById("vbar-4");
  const b5 = document.getElementById("vbar-5");

  if (b1 && b2 && b3 && b4 && b5) {
    const baseMin = Math.max(15, Math.min(95, parseFloat(min) || 30));
    const baseAvg = Math.max(15, Math.min(95, parseFloat(avg) || 50));
    const baseMax = Math.max(15, Math.min(95, parseFloat(max) || 75));

    b1.style.height = `${baseMin * 0.8}%`;
    b2.style.height = `60%`; // Batas Aman 30%
    b3.style.height = `${baseAvg}%`;
    b4.style.height = `85%`; // Batas Basah 70%
    b5.style.height = `${baseMax * 0.95}%`;
  }
}

// ==========================================
// 5. RIWAYAT PENYIRAMAN & LOG
// ==========================================
async function loadWatering() {
  try {
    const res = await fetch("/api/watering");
    const list = await res.json();
    rawWateringData = list || [];
    renderWateringTable(rawWateringData);
  } catch (err) {
    console.error("Gagal memuat log penyiraman:", err);
  }
}

function renderWateringTable(list) {
  const tbody = document.getElementById("watering-table-body");
  if (!tbody) return;

  if (!list || list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="text-center text-muted">Belum ada aktivitas penyiraman</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(item => `
    <tr>
      <td>${item.timestamp}</td>
      <td><strong>${item.trigger}</strong></td>
      <td><span class="badge badge-basah">${item.moisture_saat_itu}%</span></td>
    </tr>
  `).join("");
}

// Fitur Filter Search Bar
function filterWateringTable(query) {
  if (!query) {
    renderWateringTable(rawWateringData);
    return;
  }
  const q = query.toLowerCase();
  const filtered = rawWateringData.filter(item => 
    String(item.timestamp).toLowerCase().includes(q) ||
    String(item.trigger).toLowerCase().includes(q) ||
    String(item.moisture_saat_itu).toLowerCase().includes(q)
  );

  // Jika user mulai mencari, otomatis tampilkan container tabel log
  const tableCont = document.getElementById("watering-table-container");
  const visualStack = document.getElementById("watering-visual-stack");
  const btnToggle = document.getElementById("btn-toggle-view");
  if (tableCont && visualStack && btnToggle) {
    tableCont.style.display = "block";
    visualStack.style.display = "none";
    btnToggle.textContent = "Balok Ringkasan";
  }

  renderWateringTable(filtered);
}

// Toggle Tampilan Card 4 (Tabel Log vs Stacked Bars)
function toggleWateringView() {
  const tableCont = document.getElementById("watering-table-container");
  const visualStack = document.getElementById("watering-visual-stack");
  const btn = document.getElementById("btn-toggle-view");

  if (!tableCont || !visualStack || !btn) return;

  const isTableVisible = window.getComputedStyle(tableCont).display !== "none";

  if (isTableVisible) {
    tableCont.style.display = "none";
    visualStack.style.display = "flex";
    btn.textContent = "Buka Tabel Log";
  } else {
    tableCont.style.display = "block";
    visualStack.style.display = "none";
    btn.textContent = "Balok Ringkasan";
  }
}

// Modal Help / Panduan
function toggleHelpModal(event) {
  if (event) event.preventDefault();
  const modal = document.getElementById("help-modal");
  if (modal) {
    modal.classList.toggle("active");
  }
}

// Refresh semua data sekaligus
function refreshAllData() {
  loadLatest();
  loadHistory();
  loadStats();
  loadWatering();
}

// Inisialisasi awal saat halaman selesai dimuat
window.addEventListener("DOMContentLoaded", () => {
  renderChart([], []); // Buat kanvas grafik langsung siap sejak awal
  connectMqtt();
  loadLatest();
  loadHistory();
  loadStats();
  loadWatering();

  // Polling data berkala untuk sinkronisasi fallback jika WebSocket ada kendala
  setInterval(loadLatest, 3000);
  setInterval(loadStats, 5000);
  setInterval(loadWatering, 5000);
});
