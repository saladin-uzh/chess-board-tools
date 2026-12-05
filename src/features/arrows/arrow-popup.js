(() => {
  "use strict";
  globalThis.ChessSettingsControllers ||= {};
  globalThis.ChessSettingsControllers.arrows = function (root = document) {
    const { loadSyncedPreferences, saveSyncedPreferences, ARROW_STORAGE_KEY, normalizeArrows,
      MARKING_OPACITY_KEY, normalizeMarkingOpacity } = globalThis.ChessConfirmMoveSettings;
    const toggle = root.querySelector("#number-arrows");
    const opacity = root.querySelector("#marking-opacity");
    const output = root.querySelector("#marking-opacity-value");

    function bind(input, status, key, normalize, read, write, label) {
      let saved = normalize(null);
      let pending = null;
      let revision = 0;
      let loading = true;
      function render() {
        write(pending ?? saved);
        input.disabled = loading || pending !== null;
      }
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync" || !changes[key]) return;
        revision++;
        saved = normalize(changes[key].newValue);
        status.textContent = "";
        render();
      });
      const loadRevision = revision;
      loadSyncedPreferences(key).then(data => {
        if (revision === loadRevision) saved = normalize(data[key]);
      }).catch(() => { status.textContent = `${label} unavailable. Using defaults.`; }).finally(() => {
        loading = false;
        render();
      });
      input.addEventListener("change", async () => {
        if (loading || pending !== null) return;
        const next = normalize(read());
        const saveRevision = revision;
        pending = next;
        render();
        try {
          await saveSyncedPreferences(key, next);
          if (revision === saveRevision) saved = next;
          status.textContent = "Saved.";
        } catch { status.textContent = `Could not save ${label.toLowerCase()}.`; }
        finally { pending = null; render(); }
      });
    }

    bind(toggle, root.querySelector("#arrow-save-status"), ARROW_STORAGE_KEY, normalizeArrows,
      () => ({ enabled: toggle.checked }), saved => { toggle.checked = saved.enabled; }, "Arrow settings");
    opacity.addEventListener("input", () => { output.value = `${opacity.value}%`; });
    bind(opacity, root.querySelector("#marking-save-status"), MARKING_OPACITY_KEY, normalizeMarkingOpacity,
      () => Number(opacity.value) / 100, saved => {
        opacity.value = Math.round(saved * 100);
        output.value = `${opacity.value}%`;
      }, "Marking opacity");
  };
})();
