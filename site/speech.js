/* =====================================================
   Cross-Platform Japanese Speech Engine (speech.js)
   Works on:
   - iPhone in Silent Mode (マナーモード) via HTML5 <audio> Playback channel
   - LINE In-App Browser (iOS WKWebView & Android) where speechSynthesis fails
   - Older iOS devices (iPhone 11 / iOS 13-18) — ES2015-safe, Range/Data-URL safe
   - Offline / static fallback with iOS-hardened Web SpeechSynthesis
   ===================================================== */

(function () {
  var speechSlow = true;
  var preferredJaVoice = null;
  var audioEl = null;
  var ttsApiAvailable = null; // null = unknown, true = works, false = 404/unavailable
  var playToken = 0;
  var activeUtterance = null; // Prevent iOS WebKit GC from cutting off speechSynthesis
  var audioUnlocked = false;
  var hasSpokenOnce = false;
  var speechTimers = [];
  var dataUrlCache = new Map(); // Cache small MP3 data URLs for instant replay & Range-free fallback
  var lineHintShown = false;

  // ==================== CAPACITOR NATIVE DETECTION ====================
  function isCapacitorNative() {
    try {
      return Boolean(
        typeof window !== "undefined" &&
          window.Capacitor &&
          typeof window.Capacitor.isNativePlatform === "function" &&
          window.Capacitor.isNativePlatform()
      );
    } catch (e) {
      return false;
    }
  }

  function getCapacitorPlugin(name) {
    try {
      if (typeof window !== "undefined" && window.Capacitor && window.Capacitor.Plugins) {
        return window.Capacitor.Plugins[name] || null;
      }
    } catch (e) {}
    return null;
  }

  function getNativeOnlineTtsUrl(chunk) {
    var base =
      typeof window !== "undefined" && window.TTS_API_BASE_URL
        ? String(window.TTS_API_BASE_URL).replace(/\/+$/, "")
        : "";
    if (base) {
      return base + "/api/tts?q=" + encodeURIComponent(chunk);
    }
    return (
      "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ja&q=" +
      encodeURIComponent(chunk)
    );
  }

  // Tiny 0.05s silent WAV (used synchronously inside tap gesture to unlock iOS Playback session)
  var SILENT_WAV =
    "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

  function isLineBrowser() {
    return /Line\//i.test(navigator.userAgent || "");
  }

  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function stripRubyForSpeech(str) {
    return (str || "")
      .replace(/\{([^|{}]+)\|([^{}]+)\}/g, "$2")
      .replace(/\s+/g, " ")
      .trim();
  }

  // ==================== PERSISTENT <audio> ELEMENT ====================
  function ensureAudioEl() {
    if (audioEl) return audioEl;
    audioEl = document.createElement("audio");
    audioEl.setAttribute("playsinline", "");
    audioEl.setAttribute("webkit-playsinline", "");
    audioEl.preload = "auto";
    audioEl.style.display = "none";
    if (document.body) {
      document.body.appendChild(audioEl);
    }
    return audioEl;
  }

  function enablePlaybackAudioSession() {
    // iOS 17+ official WebKit API: forces Playback audio session even when Silent Mode switch is ON
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (e) {}
  }

  function unlockIOSAudioSync() {
    enablePlaybackAudioSession();
    var el = ensureAudioEl();
    if (audioUnlocked) return;
    // Never disturb an active/loaded real speech URL
    if (hasSpokenOnce) return;
    try {
      el.muted = false;
      el.volume = 1.0;
      el.src = SILENT_WAV;
      var p = el.play();
      if (p && typeof p.then === "function") {
        p.then(function () {
          audioUnlocked = true;
        }).catch(function () {});
      }
    } catch (e) {}
  }

  // Unlock audio session on the very first touch/click anywhere on the page (runs ONCE)
  function bindFirstGestureUnlock() {
    var handler = function () {
      window.removeEventListener("touchstart", handler, true);
      window.removeEventListener("click", handler, true);
      unlockIOSAudioSync();
    };
    window.addEventListener("touchstart", handler, { capture: true, passive: true });
    window.addEventListener("click", handler, { capture: true, passive: true });
  }
  if (typeof window !== "undefined") {
    bindFirstGestureUnlock();
  }

  // ==================== TEXT CHUNKING (iOS 13-16 SAFE — NO LOOKBEHIND) ====================
  function splitTextForTTS(text, maxLen) {
    maxLen = maxLen || 140;
    var clean = stripRubyForSpeech(text);
    if (!clean) return [];
    if (clean.length <= maxLen) return [clean];

    // ES2015-safe sentence/clause splitting (no RegExp lookbehind, works on iPhone 11 / iOS 13-16)
    var parts = clean.match(/[^。！？!?、\n]+[。！？!?、\n]*/g) || [clean];
    var chunks = [];
    var buf = "";
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      if ((buf + p).length <= maxLen) {
        buf += p;
      } else {
        if (buf) chunks.push(buf);
        if (p.length <= maxLen) {
          buf = p;
        } else {
          for (var j = 0; j < p.length; j += maxLen) {
            chunks.push(p.slice(j, j + maxLen));
          }
          buf = "";
        }
      }
    }
    if (buf) chunks.push(buf);
    return chunks;
  }

  function arrayBufferToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = "";
    var chunkSize = 0x8000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function cacheDataUrl(key, dataUrl) {
    if (dataUrlCache.size > 120) {
      var firstKey = dataUrlCache.keys().next().value;
      if (firstKey) dataUrlCache.delete(firstKey);
    }
    dataUrlCache.set(key, dataUrl);
  }

  // ==================== OPTIONAL LINE FALLBACK HELPER ====================
  function showLineExternalBrowserHint() {
    if (lineHintShown || !isLineBrowser() || typeof document === "undefined" || !document.body) return;
    lineHintShown = true;
    var bar = document.createElement("div");
    bar.id = "line-audio-hint";
    bar.style.cssText =
      "position:fixed;left:12px;right:12px;bottom:14px;z-index:9999;background:#0f172a;color:#fff;" +
      "border-radius:14px;padding:12px 14px;box-shadow:0 10px 28px rgba(0,0,0,0.28);" +
      "display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;line-height:1.45;";

    var openUrl = window.location.href;
    if (openUrl.indexOf("openExternalBrowser=1") === -1) {
      var hashIdx = openUrl.indexOf("#");
      var base = hashIdx >= 0 ? openUrl.slice(0, hashIdx) : openUrl;
      var hash = hashIdx >= 0 ? openUrl.slice(hashIdx) : "";
      openUrl = base + (base.indexOf("?") >= 0 ? "&" : "?") + "openExternalBrowser=1" + hash;
    }

    bar.innerHTML =
      '<span>🔇 LINE内ブラウザで音が出ないときは、Safariで開くと再生できます。</span>' +
      '<span style="display:flex;gap:6px;flex-shrink:0;">' +
      '<a href="' + openUrl.replace(/"/g, "&quot;") + '" style="background:#38bdf8;color:#0f172a;font-weight:700;padding:6px 10px;border-radius:8px;text-decoration:none;white-space:nowrap;">Safariで開く</a>' +
      '<button type="button" aria-label="閉じる" style="background:transparent;border:1px solid rgba(255,255,255,0.35);color:#fff;border-radius:8px;padding:4px 8px;cursor:pointer;">✕</button>' +
      "</span>";

    bar.querySelector("button").addEventListener("click", function () {
      bar.remove();
    });
    document.body.appendChild(bar);
  }

  // ==================== STOP ALL PLAYBACK ====================
  function stopSpeech() {
    playToken++;
    for (var i = 0; i < speechTimers.length; i++) {
      clearTimeout(speechTimers[i]);
    }
    speechTimers = [];
    if (audioEl) {
      try {
        audioEl.onended = null;
        audioEl.onerror = null;
        audioEl.onloadedmetadata = null;
        audioEl.oncanplay = null;
        audioEl.onplaying = null;
        audioEl.pause();
      } catch (e) {}
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    if (isCapacitorNative()) {
      var nativeTts = getCapacitorPlugin("TextToSpeech");
      if (nativeTts && typeof nativeTts.stop === "function") {
        try {
          Promise.resolve(nativeTts.stop()).catch(function () {});
        } catch (e) {}
      }
    }
    activeUtterance = null;
  }

  // ==================== TIER 1: HTML5 <audio> VIA /api/tts ====================
  function applyPlaybackRate(el) {
    var rate = speechSlow ? 0.8 : 1.0;
    try {
      el.preservesPitch = true;
      el.mozPreservesPitch = true;
      el.webkitPreservesPitch = true;
      el.defaultPlaybackRate = rate;
      el.playbackRate = rate;
    } catch (e) {}
  }

  function playViaDataUrlFallback(chunk, url, el, token, onDone, onFail) {
    if (typeof fetch !== "function") {
      onFail();
      return;
    }
    fetch(url)
      .then(function (res) {
        if (res.status === 404) {
          ttsApiAvailable = false;
          throw new Error("TTS endpoint not found");
        }
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.arrayBuffer();
      })
      .then(function (buf) {
        if (token !== playToken) return;
        if (!buf || buf.byteLength < 100) throw new Error("Empty audio");
        var dataUrl = "data:audio/mpeg;base64," + arrayBufferToBase64(buf);
        cacheDataUrl(chunk, dataUrl);
        ttsApiAvailable = true;

        el.onended = function () {
          if (token !== playToken) return;
          audioUnlocked = true;
          onDone();
        };
        el.onerror = function () {
          if (token !== playToken) return;
          onFail();
        };
        el.onloadedmetadata = function () { applyPlaybackRate(el); };
        el.onplaying = function () { applyPlaybackRate(el); };

        el.src = dataUrl;
        el.muted = false;
        el.volume = 1.0;
        applyPlaybackRate(el);
        try { el.load(); } catch (e) {}
        var p = el.play();
        if (p && typeof p.then === "function") {
          p.then(function () {
            if (token === playToken) {
              audioUnlocked = true;
              applyPlaybackRate(el);
            }
          }).catch(function () {
            if (token === playToken) onFail();
          });
        }
      })
      .catch(function () {
        if (token === playToken) onFail();
      });
  }

  function playAudioChunks(chunks, token) {
    if (token !== playToken || chunks.length === 0) return;
    enablePlaybackAudioSession();
    var el = ensureAudioEl();
    var idx = 0;

    function playNext() {
      if (token !== playToken || idx >= chunks.length) return;
      var chunk = chunks[idx++];
      var url = "api/tts?q=" + encodeURIComponent(chunk);
      var cachedDataUrl = dataUrlCache.get(chunk);
      var retriedWithDataUrl = Boolean(cachedDataUrl);

      function handleFinalFail() {
        if (token !== playToken) return;
        if (idx === 1) {
          speakWithWebSpeech(chunks.join(" "), token, true);
        }
      }

      el.onended = function () {
        if (token !== playToken) return;
        ttsApiAvailable = true;
        audioUnlocked = true;
        playNext();
      };

      el.onerror = function () {
        if (token !== playToken) return;
        if (!retriedWithDataUrl) {
          retriedWithDataUrl = true;
          playViaDataUrlFallback(chunk, url, el, token, playNext, handleFinalFail);
        } else {
          handleFinalFail();
        }
      };

      el.onloadedmetadata = function () { applyPlaybackRate(el); };
      el.oncanplay = function () { applyPlaybackRate(el); };
      el.onplaying = function () { applyPlaybackRate(el); };

      el.src = cachedDataUrl || url;
      el.muted = false;
      el.volume = 1.0;
      applyPlaybackRate(el);
      try { el.load(); } catch (e) {}

      try {
        var p = el.play();
        if (p && typeof p.then === "function") {
          p.then(function () {
            if (token === playToken) {
              ttsApiAvailable = true;
              audioUnlocked = true;
              applyPlaybackRate(el);
            }
          }).catch(function () {
            if (token !== playToken) return;
            if (!retriedWithDataUrl) {
              retriedWithDataUrl = true;
              playViaDataUrlFallback(chunk, url, el, token, playNext, handleFinalFail);
            } else {
              handleFinalFail();
            }
          });
        }
      } catch (e) {
        if (token === playToken) handleFinalFail();
      }
    }

    playNext();
  }

  // ==================== TIER 2: iOS-HARDENED WEB SPEECH FALLBACK ====================
  function pickJapaneseVoice() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    var jaVoices = voices.filter(function (v) { return /^ja/i.test(v.lang); });
    if (jaVoices.length === 0) return null;
    var priorities = ["Kyoko (Enhanced)", "Kyoko", "O-Ren", "Google 日本語", "Nanami", "Haruka", "Hattori"];
    for (var i = 0; i < priorities.length; i++) {
      var name = priorities[i];
      for (var j = 0; j < jaVoices.length; j++) {
        if (jaVoices[j].name.indexOf(name) !== -1) return jaVoices[j];
      }
    }
    for (var k = 0; k < jaVoices.length; k++) {
      if (jaVoices[k].localService) return jaVoices[k];
    }
    return jaVoices[0];
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    preferredJaVoice = pickJapaneseVoice();
    window.speechSynthesis.onvoiceschanged = function () {
      preferredJaVoice = pickJapaneseVoice();
    };
  }

  function speakWithWebSpeech(cleanText, token, afterAudioFailed) {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !cleanText) {
      if (afterAudioFailed) showLineExternalBrowserHint();
      return;
    }
    enablePlaybackAudioSession();

    var synth = window.speechSynthesis;
    var wasBusy = synth.speaking || synth.pending;
    if (wasBusy) {
      try { synth.cancel(); } catch (e) {}
    }

    function doSpeak() {
      if (token !== playToken) return;
      var u = new SpeechSynthesisUtterance(cleanText);
      u.lang = "ja-JP";
      if (!preferredJaVoice) preferredJaVoice = pickJapaneseVoice();
      if (preferredJaVoice) u.voice = preferredJaVoice;
      u.rate = speechSlow ? 0.68 : 0.9;
      u.pitch = 1.0;
      u.volume = 1.0;
      activeUtterance = u;
      u.onend = function () {
        if (activeUtterance === u) activeUtterance = null;
      };
      u.onerror = function () {
        if (activeUtterance === u) activeUtterance = null;
        if (afterAudioFailed) showLineExternalBrowserHint();
      };
      try {
        synth.resume();
        synth.speak(u);
      } catch (e) {
        if (afterAudioFailed) showLineExternalBrowserHint();
      }
    }

    // On iOS WebKit, calling speak() immediately after cancel() can silently drop the utterance.
    if (wasBusy && isIOS()) {
      var t = setTimeout(doSpeak, 60);
      speechTimers.push(t);
    } else {
      doSpeak();
    }
  }

  // ==================== TIER 1B: CAPACITOR NATIVE (ONLINE-FIRST + OFFLINE NATIVE TTS) ====================
  function speakWithNativeTTS(cleanText, token) {
    if (token !== playToken || !cleanText) return;
    var nativeTts = getCapacitorPlugin("TextToSpeech");
    if (!nativeTts || typeof nativeTts.speak !== "function") {
      speakWithWebSpeech(cleanText, token, false);
      return;
    }
    try {
      var opts = {
        text: cleanText,
        lang: "ja-JP",
        rate: speechSlow ? 0.75 : 1.0,
        pitch: 1.0,
        volume: 1.0,
        category: "playback",
        queueStrategy: 0
      };
      Promise.resolve(nativeTts.speak(opts)).catch(function () {
        if (token === playToken) {
          speakWithWebSpeech(cleanText, token, false);
        }
      });
    } catch (e) {
      if (token === playToken) {
        speakWithWebSpeech(cleanText, token, false);
      }
    }
  }

  function playDataUrlOnAudioEl(dataUrl, el, token, onDone, onFail) {
    if (token !== playToken) return;
    el.onended = function () {
      if (token !== playToken) return;
      audioUnlocked = true;
      onDone();
    };
    el.onerror = function () {
      if (token !== playToken) return;
      onFail();
    };
    el.onloadedmetadata = function () { applyPlaybackRate(el); };
    el.oncanplay = function () { applyPlaybackRate(el); };
    el.onplaying = function () { applyPlaybackRate(el); };

    el.src = dataUrl;
    el.muted = false;
    el.volume = 1.0;
    applyPlaybackRate(el);
    try { el.load(); } catch (e) {}

    try {
      var p = el.play();
      if (p && typeof p.then === "function") {
        p.then(function () {
          if (token === playToken) {
            audioUnlocked = true;
            applyPlaybackRate(el);
          }
        }).catch(function () {
          if (token === playToken) onFail();
        });
      }
    } catch (e) {
      if (token === playToken) onFail();
    }
  }

  function fetchNativeOnlineTtsDataUrl(chunk) {
    var capHttp = getCapacitorPlugin("CapacitorHttp");
    var url = getNativeOnlineTtsUrl(chunk);

    if (capHttp && typeof capHttp.get === "function") {
      return capHttp
        .get({
          url: url,
          responseType: "blob",
          connectTimeout: 3500,
          readTimeout: 5000,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
            Accept: "*/*"
          }
        })
        .then(function (res) {
          if (!res || res.status !== 200 || !res.data || typeof res.data !== "string" || res.data.length < 100) {
            throw new Error("Native HTTP TTS failed: " + (res ? res.status : "no response"));
          }
          var b64 = res.data.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
          return "data:audio/mpeg;base64," + b64;
        });
    }

    return Promise.reject(new Error("CapacitorHttp unavailable"));
  }

  function playNativeOnlineFirst(chunks, token) {
    if (token !== playToken || chunks.length === 0) return;

    // If completely offline and first chunk isn't cached, go straight to native offline TTS
    var isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (isOffline && !dataUrlCache.has(chunks[0])) {
      speakWithNativeTTS(chunks.join(" "), token);
      return;
    }

    enablePlaybackAudioSession();
    var el = ensureAudioEl();
    var idx = 0;

    function playNext() {
      if (token !== playToken || idx >= chunks.length) return;
      var currentIdx = idx;
      var chunk = chunks[idx++];
      var remainingText = chunks.slice(currentIdx).join(" ");

      function fallbackToNative() {
        if (token !== playToken) return;
        speakWithNativeTTS(remainingText, token);
      }

      var cachedDataUrl = dataUrlCache.get(chunk);
      if (cachedDataUrl) {
        playDataUrlOnAudioEl(cachedDataUrl, el, token, playNext, fallbackToNative);
        return;
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        fallbackToNative();
        return;
      }

      fetchNativeOnlineTtsDataUrl(chunk)
        .then(function (dataUrl) {
          if (token !== playToken) return;
          cacheDataUrl(chunk, dataUrl);
          playDataUrlOnAudioEl(dataUrl, el, token, playNext, fallbackToNative);
        })
        .catch(function () {
          fallbackToNative();
        });
    }

    playNext();
  }

  // ==================== PUBLIC API ====================
  function speakJa(text) {
    var clean = stripRubyForSpeech(text);
    if (!clean) return;

    hasSpokenOnce = true;
    stopSpeech();
    var token = playToken;

    // Synchronously activate Playback audio session inside the tap gesture
    enablePlaybackAudioSession();

    // Capacitor Native App (iOS / Android):
    // Online TTS first (same voice quality as Web), automatic offline fallback to native OS TTS
    if (isCapacitorNative()) {
      var nativeChunks = splitTextForTTS(clean);
      playNativeOnlineFirst(nativeChunks, token);
      return;
    }

    // Prefer HTML5 <audio> via /api/tts:
    // - Plays even when iPhone is in Silent Mode (マナーモード)!
    // - Works inside LINE In-App Browser (WKWebView) and iPhone 11!
    if (ttsApiAvailable !== false) {
      var chunks = splitTextForTTS(clean);
      playAudioChunks(chunks, token);
      return;
    }

    // Fallback when running on a static host without /api/tts
    speakWithWebSpeech(clean, token, false);
  }

  function setSpeechSlow(isSlow) {
    speechSlow = Boolean(isSlow);
    if (audioEl && !audioEl.paused) {
      applyPlaybackRate(audioEl);
    }
  }

  function isSpeechSlow() {
    return speechSlow;
  }

  if (typeof window !== "undefined") {
    window.speakJa = speakJa;
    window.stopSpeechJa = stopSpeech;
    window.setSpeechSlow = setSpeechSlow;
    window.isSpeechSlow = isSpeechSlow;
    window.stripRubyForSpeech = stripRubyForSpeech;
    window.unlockSpeechAudio = unlockIOSAudioSync;
  }
})();
