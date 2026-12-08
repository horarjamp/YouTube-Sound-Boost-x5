// При установке — ставим дефолты
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["boostFactor", "enabled"], (data) => {
    if (data.boostFactor === undefined) {
      chrome.storage.local.set({ boostFactor: 1.0, enabled: true });
    }
  });
});