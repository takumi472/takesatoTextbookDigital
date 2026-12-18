/* =====================================================
   Capacitor Native App Bridge (capacitor-bridge.js)
   Safe no-op on Web browsers; enhances iOS/Android app UX:
   - Adds platform classes (is-capacitor, is-ios, is-android)
   - Handles Android hardware back button cleanly
   - Stops TTS playback when app moves to background
   ===================================================== */

(function () {
  // Optional: If you want the native app to use your own Cloud Run /api/tts proxy
  // instead of direct Google Translate TTS, set the origin URL below (no trailing slash).
  // Example: window.TTS_API_BASE_URL = "https://your-service-xxxxxx-an.a.run.app";
  if (typeof window !== "undefined" && typeof window.TTS_API_BASE_URL === "undefined") {
    window.TTS_API_BASE_URL = "";
  }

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

  if (!isCapacitorNative()) return;

  try {
    var platform =
      typeof window.Capacitor.getPlatform === "function"
        ? window.Capacitor.getPlatform()
        : "";
    var root = document.documentElement;
    if (root) {
      root.classList.add("is-capacitor");
      if (platform) root.classList.add("is-" + platform);
    }

    var AppPlugin =
      window.Capacitor.Plugins && window.Capacitor.Plugins.App;

    if (AppPlugin && typeof AppPlugin.addListener === "function") {
      // Android hardware back button: navigate back within app, or return to bookshelf
      AppPlugin.addListener("backButton", function (event) {
        if (typeof window.stopSpeechJa === "function") {
          window.stopSpeechJa();
        }
        var path = window.location.pathname || "/";
        var isRoot = path === "/" || path.endsWith("/index.html");
        if (!isRoot) {
          if (event && event.canGoBack && window.history.length > 1) {
            window.history.back();
          } else {
            window.location.href = "./";
          }
          return;
        }
        if (typeof AppPlugin.exitApp === "function") {
          AppPlugin.exitApp();
        }
      });

      // Stop reading aloud when app goes to background
      AppPlugin.addListener("appStateChange", function (state) {
        if (state && state.isActive === false && typeof window.stopSpeechJa === "function") {
          window.stopSpeechJa();
        }
      });
    }
  } catch (e) {}
})();
