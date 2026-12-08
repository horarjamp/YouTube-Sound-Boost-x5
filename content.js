(() => {
  // Защита от двойного запуска при обновлении расширения
  if (window.__ytBoosterLoaded) return;
  window.__ytBoosterLoaded = true;

  let audioContext = null;
  let gainNode = null;
  let compressor = null;
  let sourceNode = null;
  let attachedVideo = null;
  const boundVideos = new WeakSet();

  let targetFactor = 1.0;
  let enabled = true;

  // ===== АУДИО ЧАСТЬ =====
  
  function ensureContext() {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }
    return audioContext;
  }

  function buildChain(video) {
    const ctx = ensureContext();

    if (attachedVideo === video && gainNode) {
      applyGain();
      return true;
    }

    if (sourceNode) {
      try { sourceNode.disconnect(); } catch (_) {}
      sourceNode = null;
    }

    if (boundVideos.has(video)) {
      return false; 
    }

    try {
      sourceNode = ctx.createMediaElementSource(video);
      boundVideos.add(video);
    } catch (e) {
      console.warn("[Booster] не удалось создать источник:", e);
      return false;
    }

    gainNode = ctx.createGain();
    compressor = ctx.createDynamicsCompressor();
    
    // Защита от клиппинга
    compressor.threshold.value = -6;
    compressor.knee.value = 6;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;

    sourceNode.connect(gainNode);
    gainNode.connect(compressor);
    compressor.connect(ctx.destination);

    attachedVideo = video;
    applyGain();
    return true;
  }

  function applyGain() {
    if (!gainNode) return;
    const value = enabled ? targetFactor : 1.0;
    
    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }
    
    gainNode.gain.cancelScheduledValues(audioContext.currentTime);
    gainNode.gain.value = value;
  }

  function findVideo() {
    return document.querySelector("#movie_player video") ||
           document.querySelector("video.html5-main-video") ||
           document.querySelector("video");
  }

  function tryAttach() {
    const v = findVideo();
    if (!v) return false;
    return buildChain(v);
  }

  // ===== ИНТЕГРАЦИЯ В ПАНЕЛЬ YOUTUBE =====

  let globalMenu = null;

  function getGlobalMenu() {
    if (globalMenu) return globalMenu;

    globalMenu = document.createElement("div");
    globalMenu.className = "ytp-booster-global-menu";
    Object.assign(globalMenu.style, {
      position: "fixed",
      backgroundColor: "rgba(28, 28, 28, 0.95)",
      borderRadius: "8px",
      padding: "6px",
      display: "none",
      flexDirection: "column",
      gap: "2px",
      zIndex: "2147483647",
      backdropFilter: "blur(10px)",
      border: "1px solid rgba(255,255,255,0.1)",
      boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
      opacity: "0",
      transform: "scale(0.95)",
      transition: "opacity 0.15s, transform 0.15s",
      transformOrigin: "bottom center",
    });

    [1, 1.5, 2, 3, 4, 5].forEach(val => {
      const opt = document.createElement("div");
      opt.dataset.val = val;
      opt.innerText = val === 1 ? "Норма (1x)" : `${val}x`;
      Object.assign(opt.style, {
        color: "#eee",
        padding: "6px 16px",
        fontSize: "13px",
        cursor: "pointer",
        borderRadius: "4px",
        textAlign: "center",
        whiteSpace: "nowrap",
        transition: "background-color 0.1s",
      });

      opt.addEventListener("mouseenter", () => opt.style.backgroundColor = "rgba(255,255,255,0.15)");
      opt.addEventListener("mouseleave", () => {
        if (parseFloat(opt.dataset.val) !== targetFactor) {
          opt.style.backgroundColor = "transparent";
        }
      });

      opt.addEventListener("click", (e) => {
        e.stopPropagation();
        targetFactor = parseFloat(opt.dataset.val);
        enabled = true;
               try {
          if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ boostFactor: targetFactor, enabled: true }, () => {
              // Эта функция обратного вызова нужна, чтобы Chrome не ругался на "unchecked runtime.lastError"
              if (chrome.runtime.lastError) {
                console.warn("[Booster] Ошибка сохранения:", chrome.runtime.lastError);
              }
            });
          }
        } catch (err) {
          // Игнорируем ошибку, если API недоступно
        }

        applyGain();
        
        const wrapper = document.querySelector(".ytp-booster-wrapper");
        if (wrapper) updateButtonLabel(wrapper);
        
        closeGlobalMenu();
      });

      globalMenu.appendChild(opt);
    });

    document.body.appendChild(globalMenu);
    return globalMenu;
  }

  function openGlobalMenu(anchorEl) {
    const menu = getGlobalMenu();
    const rect = anchorEl.getBoundingClientRect();
    
    Array.from(menu.children).forEach(opt => {
      if (parseFloat(opt.dataset.val) === targetFactor) {
        opt.style.backgroundColor = "rgba(255,255,255,0.25)";
        opt.style.fontWeight = "bold";
      } else {
        opt.style.backgroundColor = "transparent";
        opt.style.fontWeight = "normal";
      }
    });

    menu.style.display = "flex";
    
    const menuRect = menu.getBoundingClientRect();
    const top = rect.top - menuRect.height - 0;
    const left = rect.left + (rect.width / 2) - (menuRect.width / 2);

    menu.style.top = `${Math.max(10, top)}px`;
    menu.style.left = `${Math.max(10, left)}px`;

    requestAnimationFrame(() => {
      menu.style.opacity = "1";
      menu.style.transform = "scale(1)";
    });
  }

  function closeGlobalMenu() {
    if (!globalMenu) return;
    globalMenu.style.opacity = "0";
    globalMenu.style.transform = "scale(0.95)";
    setTimeout(() => {
      if (globalMenu.style.opacity === "0") globalMenu.style.display = "none";
    }, 150);
  }

  function createBoosterButton() {
    const wrapper = document.createElement("div");
    wrapper.className = "ytp-button ytp-booster-wrapper";
    Object.assign(wrapper.style, {
      position: "relative",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      cursor: "pointer",
      padding: "0 8px",
      width: "auto",
      height: "100%",
    });

    const btn = document.createElement("div");
    Object.assign(btn.style, {
      display: "flex",
      alignItems: "center",
      color: "#fff",
      fontWeight: "bold",
      fontSize: "13px",
      opacity: "0.9",
      transition: "opacity 0.2s",
    });

    wrapper.appendChild(btn);

    // Открываем/закрываем меню при клике
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (globalMenu && globalMenu.style.display === "flex") {
        closeGlobalMenu();
      } else {
        openGlobalMenu(wrapper);
      }
    });

    updateButtonLabel(wrapper);
    return wrapper;
  }

  function updateButtonLabel(wrapper) {
    const btn = wrapper.firstElementChild;
    if (!btn) return;

    const label = targetFactor > 1 ? `${targetFactor.toFixed(1).replace('.0', '')}x` : "";
    wrapper.title = `Усиление: ${targetFactor.toFixed(1)}x`;
    btn.style.color = enabled && targetFactor > 1 ? "#ff4444" : "#fff";
    
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" width="22" height="22" style="margin-right: ${label ? '4px' : '0'}; fill: currentColor;">
        <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>
      </svg>
      <span style="font-weight: 500;">${label}</span>
    `;
  }

  function mountBoosterButton() {
    const rightControls = document.querySelector(".ytp-right-controls");
    if (!rightControls) return;

    if (rightControls.querySelector(".ytp-booster-wrapper")) return;

    const btn = createBoosterButton();
    rightControls.insertBefore(btn, rightControls.firstChild);
  }

    // ===== ГЛОБАЛЬНЫЕ СЛУШАТЕЛИ ДЛЯ ЗАКРЫТИЯ МЕНЮ =====
  
  // Закрываем меню, если кликнули мимо него и мимо кнопки
  document.addEventListener("mousedown", (e) => {
    if (globalMenu && globalMenu.style.display === "flex") {
      const clickedMenu = globalMenu.contains(e.target);
      const clickedBtn = e.target.closest(".ytp-booster-wrapper");
      
      // Если клик был НЕ по меню и НЕ по кнопке — закрываем
      if (!clickedMenu && !clickedBtn) {
        closeGlobalMenu();
      }
    }
  });

  // Защита от закрытия/паузы при клике ВНУТРИ меню
  document.addEventListener("mousedown", (e) => {
    if (globalMenu && globalMenu.contains(e.target)) {
      e.stopPropagation(); // Чтобы YouTube не ставил видео на паузу
    }
  }, true); // true = фаза перехвата (срабатывает раньше YouTube)

  // Закрываем при уводе курсора за пределы плеера
  // Слушаем на #movie_player, а не на document, так как меню в body
  document.addEventListener("mouseleave", (e) => {
    if (e.target.id === "movie_player" || e.target.classList?.contains("html5-video-player")) {
      if (globalMenu && globalMenu.style.display === "flex") {
        // Даем 100мс форы, чтобы курсор успел зайти на меню
        setTimeout(() => {
          if (globalMenu && globalMenu.style.display === "flex" && !globalMenu.matches(':hover')) {
            closeGlobalMenu();
          }
        }, 100);
      }
    }
  }, true);

  // ===== ОБЪЕДИНЕННЫЙ OBSERVER =====
  let lastVideo = null;
  const masterObserver = new MutationObserver(() => {
    const v = findVideo();
    if (v && v !== lastVideo) {
      lastVideo = v;
      setTimeout(tryAttach, 300);
    }
    mountBoosterButton();
  });
  
  const playerContainer = document.querySelector("#movie_player") || document.body;
  masterObserver.observe(playerContainer, { childList: true, subtree: true });

  setTimeout(mountBoosterButton, 1000);
  setInterval(tryAttach, 2000);

  // ===== СЛУШАТЕЛИ СООБЩЕНИЙ =====
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "setBoost") {
      targetFactor = msg.factor;
      enabled = msg.enabled !== false;
      tryAttach();
      applyGain();
      
      const wrapper = document.querySelector(".ytp-booster-wrapper");
      if (wrapper) updateButtonLabel(wrapper);
      
      sendResponse({ ok: true, factor: targetFactor, enabled });
      return true;
    }
    if (msg.type === "getState") {
      sendResponse({ factor: targetFactor, enabled, attached: !!attachedVideo });
      return true;
    }
    if (msg.type === "ping") {
      sendResponse({ ok: true });
      return true;
    }
  });

  // ===== ИНИЦИАЛИЗАЦИЯ =====
  chrome.storage.local.get(["boostFactor", "enabled"], (data) => {
    if (typeof data.boostFactor === "number") targetFactor = data.boostFactor;
    if (typeof data.enabled === "boolean") enabled = data.enabled;
    
    const iv = setInterval(() => {
      if (tryAttach()) clearInterval(iv);
    }, 500);
    setTimeout(() => clearInterval(iv), 15000);
  });

  document.addEventListener("click", () => {
    if (audioContext && audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }
  }, { passive: true });

})();
