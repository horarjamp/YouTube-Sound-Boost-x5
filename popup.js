const slider = document.getElementById("factorSlider");
const factorValue = document.getElementById("factorValue");
const toggle = document.getElementById("toggle");
const presets = document.querySelectorAll(".presets button");
const status = document.getElementById("status");

let state = { factor: 1.0, enabled: true };

function refreshUI() {
  factorValue.textContent = state.factor.toFixed(1);
  slider.value = state.factor;
  toggle.checked = state.enabled;
  presets.forEach(btn => {
    btn.classList.toggle("active", parseFloat(btn.dataset.factor) === state.factor);
  });
}

async function applyToTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  // Проверка: это YouTube?
  if (!tab.url || !tab.url.includes("youtube.com")) {
    status.textContent = "⚠️ Откройте YouTube";
    return;
  }

  try {
    const resp = await chrome.tabs.sendMessage(tab.id, {
      type: "setBoost",
      factor: state.factor,
      enabled: state.enabled
    });
    status.textContent = resp?.attached
      ? `Активно: ${state.factor.toFixed(1)}×`
      : `Ждём плеер…`;
  } catch (e) {
    status.textContent = "Перезагрузите вкладку YouTube";
  }
}

function saveAndApply() {
  chrome.storage.local.set({ boostFactor: state.factor, enabled: state.enabled });
  applyToTab();
}

// Загрузка состояния
chrome.storage.local.get(["boostFactor", "enabled"], (data) => {
  state.factor = data.boostFactor ?? 1.0;
  state.enabled = data.enabled ?? true;
  refreshUI();
  applyToTab();
});

// Слушатели
slider.addEventListener("input", () => {
  state.factor = parseFloat(slider.value);
  factorValue.textContent = state.factor.toFixed(1);
  presets.forEach(btn => {
    btn.classList.toggle("active", parseFloat(btn.dataset.factor) === state.factor);
  });
});
slider.addEventListener("change", saveAndApply);

presets.forEach(btn => {
  btn.addEventListener("click", () => {
    state.factor = parseFloat(btn.dataset.factor);
    refreshUI();
    saveAndApply();
  });
});

toggle.addEventListener("change", () => {
  state.enabled = toggle.checked;
  saveAndApply();
});