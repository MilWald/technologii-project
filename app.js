// ============ CONFIG ============
// Пока мы на этапе фронта: используем мок.
// Позже переключишь на реальный API, просто поставив USE_MOCK = false.
const USE_MOCK = false;

// Если бэк будет на другом домене/порту — укажи тут, например: "http://localhost:3000"
const API_BASE = "http://localhost:3000";


// База для короткой ссылки (в мок-режиме). В реале это будет домен твоего сервиса.
const BASE_SHORT_URL = window.location.origin;

// ============ UI ELEMENTS ============
const urlInput = document.getElementById("urlInput");
const shortBtn = document.getElementById("shortBtn");
const qrBtn = document.getElementById("qrBtn");
const clearBtn = document.getElementById("clearBtn");

const alertBox = document.getElementById("alert");
const resultCard = document.getElementById("resultCard");
const shortLinkEl = document.getElementById("shortLink");
const copyBtn = document.getElementById("copyBtn");
const openBtn = document.getElementById("openBtn");

const qrTarget = document.getElementById("qrTarget");
const qrFallback = document.getElementById("qrFallback");
const qrStatus = document.getElementById("qrStatus");

// ============ STATE ============
let lastShortUrl = null;

// ============ HELPERS ============
function setLoading(isLoading) {
  if (isLoading) shortBtn.classList.add("loading");
  else shortBtn.classList.remove("loading");

  shortBtn.disabled = isLoading;
  qrBtn.disabled = isLoading;
  clearBtn.disabled = isLoading;
  urlInput.disabled = isLoading;
}

function showError(message) {
  alertBox.textContent = message;
  alertBox.classList.add("show");
}

function clearError() {
  alertBox.textContent = "";
  alertBox.classList.remove("show");
}

function showResult(shortUrl) {
  resultCard.classList.remove("hidden");
  shortLinkEl.textContent = shortUrl;
  shortLinkEl.href = shortUrl;
}

function resetQR() {
  qrTarget.innerHTML = "";
  qrFallback.style.display = "flex";
  qrStatus.textContent = "Нажми “QR”";
}


function isValidHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function generateCode(length = 7) {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

// ============ API (MOCK/REAL) ============
async function shortenUrl(longUrl) {
  if (USE_MOCK) {
    // Имитация задержки сети
    await new Promise((r) => setTimeout(r, 450));
    const code = generateCode(7);
    return { code, shortUrl: `${BASE_SHORT_URL}/${code}` };
  }

  const res = await fetch(`${API_BASE}/shorten`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: longUrl }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `Ошибка API: ${res.status}`);
  }

  return await res.json(); // ожидаем { code, shortUrl }
}

// ============ QR ============
async function renderQR(text) {
  const QR = window.QRCode;
  if (typeof QR !== "function") {
    throw new Error("QR библиотека не загружена (qrcode.min.js).");
  }

  qrStatus.textContent = "Генерирую…";
  qrFallback.style.display = "none";
  qrTarget.innerHTML = "";

  new QR(qrTarget, {
    text,
    width: 240,
    height: 240,
    correctLevel: QR.CorrectLevel.M,
  });

  qrStatus.textContent = "Готово";
}

// ============ EVENTS ============
shortBtn.addEventListener("click", async () => {
  clearError();

  const value = urlInput.value.trim();

  if (!value) {
    showError("Вставь URL.");
    return;
  }
  if (!isValidHttpUrl(value)) {
    showError("Некорректный URL. Нужен http:// или https://");
    return;
  }

  setLoading(true);

  try {
    const data = await shortenUrl(value);
    lastShortUrl = data.shortUrl;

    showResult(lastShortUrl);
    resetQR(); // QR не генерим автоматически — по кнопке QR
  } catch (e) {
    showError(e?.message || "Не удалось сократить ссылку.");
  } finally {
    setLoading(false);
  }
});

qrBtn.addEventListener("click", async () => {
  clearError();

  if (!lastShortUrl) {
    showError("Сначала сгенерируй короткую ссылку.");
    return;
  }

  try {
    await renderQR(lastShortUrl);
  } catch (e) {
    showError("Не удалось сгенерировать QR.");
  }
});

copyBtn.addEventListener("click", async () => {
  if (!lastShortUrl) return;
  try {
    await navigator.clipboard.writeText(lastShortUrl);
    copyBtn.textContent = "Copied";
    setTimeout(() => (copyBtn.textContent = "Copy"), 900);
  } catch {
    showError("Не удалось скопировать (clipboard недоступен).");
  }
});

openBtn.addEventListener("click", () => {
  if (!lastShortUrl) return;
  window.open(lastShortUrl, "_blank", "noreferrer");
});

clearBtn.addEventListener("click", () => {
  urlInput.value = "";
  lastShortUrl = null;
  clearError();
  resultCard.classList.add("hidden");
  resetQR();
  urlInput.focus();
});

// Enter = shorten
urlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") shortBtn.click();
});

// Init
resetQR();
