(() => {
  "use strict";
  globalThis.ChessSettingsControllers ||= {};
  globalThis.ChessSettingsControllers.assist = function (root = document) {
    const { loadSyncedPreferences, saveSyncedPreferences, ASSIST_STORAGE_KEY, normalizeAssist } = globalThis.ChessConfirmMoveSettings;
    const keyboard = root.querySelector("#keyboard-enabled");
    const ticking = root.querySelector("#ticking-enabled");
    const frequency = root.querySelector("#tick-frequency");
    const volume = root.querySelector("#tick-volume");
    const volumeValue = root.querySelector("#tick-volume-value");
    const controls = [keyboard, ticking, frequency, volume];
    const keyboardStatus = root.querySelector("#keyboard-save-status");
    const status = root.querySelector("#assist-save-status");
    let saved = normalizeAssist(null);
    let revision = 0;
    let loading = true;
    let saving = false;
    function render() {
      keyboard.checked = saved.keyboard;
      ticking.checked = saved.ticking;
      frequency.value = saved.tickMode === "amount" ? String(saved.tickFrequency) : saved.tickMode;
      volume.value = String(saved.tickVolume);
      volumeValue.textContent = `${saved.tickVolume}%`;
      for (const control of controls) control.disabled = loading || saving;
    }
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync" || !changes[ASSIST_STORAGE_KEY]) return;
      revision++;
      saved = normalizeAssist(changes[ASSIST_STORAGE_KEY].newValue);
      render();
    });
    const loadRevision = revision;
    loadSyncedPreferences(ASSIST_STORAGE_KEY).then(data => {
      if (revision === loadRevision) saved = normalizeAssist(data[ASSIST_STORAGE_KEY]);
    }).catch(() => { status.textContent = "Board helper settings unavailable. Using defaults."; })
      .finally(() => { loading = false; render(); });
    async function save(targetStatus) {
      if (loading || saving) return;
      const next = normalizeAssist({ keyboard: keyboard.checked, ticking: ticking.checked,
        tickMode: ["auto", "increment"].includes(frequency.value) ? frequency.value : "amount",
        tickFrequency: Number(frequency.value), tickVolume: Number(volume.value) });
      const saveRevision = revision;
      saving = true;
      for (const control of controls) control.disabled = true;
      try {
        await saveSyncedPreferences(ASSIST_STORAGE_KEY, next);
        if (revision === saveRevision) saved = next;
        targetStatus.textContent = "Saved.";
      } catch { targetStatus.textContent = "Could not save board helper settings."; }
      finally { saving = false; render(); }
    }
    for (const control of controls) control.addEventListener("change", () => save(control === keyboard ? keyboardStatus : status));
    volume.addEventListener("input", () => { volumeValue.textContent = `${volume.value}%`; });
  };
})();
