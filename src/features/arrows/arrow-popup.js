(() => {
  "use strict";
  globalThis.ChessSettingsControllers ||= {};
  globalThis.ChessSettingsControllers.arrows = function (root = document, { clearMarkings } = {}) {
    const { loadSyncedPreferences, saveSyncedPreferences, ARROW_STORAGE_KEY, normalizeArrows,
      PERSISTENT_MARKINGS_KEY, normalizePersistentMarkings,
      MARKING_OPACITY_KEY, normalizeMarkingOpacity } = globalThis.ChessConfirmMoveSettings;
    const toggle = root.querySelector("#number-arrows");
    const persistence = root.querySelector("#persistent-markings");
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
    bind(persistence, root.querySelector("#persistent-markings-save-status"), PERSISTENT_MARKINGS_KEY, normalizePersistentMarkings,
      () => persistence.checked, saved => { persistence.checked = saved; }, "Marking persistence");
    opacity.addEventListener("input", () => { output.value = `${opacity.value}%`; });
    bind(opacity, root.querySelector("#marking-save-status"), MARKING_OPACITY_KEY, normalizeMarkingOpacity,
      () => Number(opacity.value) / 100, saved => {
        opacity.value = Math.round(saved * 100);
        output.value = `${opacity.value}%`;
      }, "Marking opacity");

    if (typeof clearMarkings === "function") {
      const clear = root.querySelector("#clear-markings-in-tab");
      const feedback = root.querySelector("#clear-markings-feedback");
      let feedbackTimer;
      clear.disabled = false;
      clear.addEventListener("click", async () => {
        clear.disabled = true;
        clearTimeout(feedbackTimer);
        feedback.textContent = "";
        try {
          const cleared = await clearMarkings();
          if (!Number.isSafeInteger(cleared) || cleared < 0) throw new Error("Clear markings unavailable");
          feedback.textContent = cleared ? "Manual markings cleared." : "No manual markings to clear.";
          feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 1800);
        } catch {
          feedback.textContent = "Could not clear markings. Open or reload the Chess.com tab and try again.";
        } finally {
          clear.disabled = false;
        }
      });
    }
  };
})();
