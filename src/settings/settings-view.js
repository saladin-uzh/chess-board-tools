(() => {
  "use strict";
  // Static extension markup shared by the toolbar and page settings.
  const markup = `
      <form class="settings" id="settings-form">
        <label class="field" for="confirm-key">
          <span>Confirm move key</span>
          <select id="confirm-key" name="confirmKeyCode" disabled></select>
        </label>

        <label class="field" for="cancel-key">
          <span>Cancel move key</span>
          <select id="cancel-key" name="cancelKeyCode" disabled></select>
        </label>

        <p class="status" id="status" role="status" aria-live="polite"></p>
      </form>
      <section class="assist-settings" aria-label="Board helpers">
        <label class="field fog-toggle" for="keyboard-enabled">
          <span>Keyboard board control</span><input id="keyboard-enabled" type="checkbox" disabled>
        </label>
        <p>Use physical QWERTY keys: b then 2; promotion q/r/b/n. Pauses in input fields.</p>
        <p class="status" id="keyboard-save-status" role="status" aria-live="polite"></p>
        <label class="field fog-toggle" for="ticking-enabled">
          <span>Tick during my turn</span><input id="ticking-enabled" type="checkbox" disabled>
        </label>
        <div class="tick-controls">
          <label class="field" for="tick-frequency">
            <span>Tick frequency</span>
            <select id="tick-frequency" disabled>
              <option value="auto">Auto</option>
              <option value="increment">Increment</option>
              <option value="2">2 seconds</option>
              <option value="5">5 seconds</option>
              <option value="10">10 seconds</option>
              <option value="15">15 seconds</option>
              <option value="20">20 seconds</option>
              <option value="30">30 seconds</option>
            </select>
          </label>
          <label class="field" for="tick-volume">
            <span>Tick volume <output id="tick-volume-value" for="tick-volume">50%</output></span>
            <input id="tick-volume" type="range" min="0" max="100" step="1" value="50" disabled>
          </label>
        </div>
        <p>Visible game tabs only; interact to enable audio.</p>
        <p class="status" id="assist-save-status" role="status" aria-live="polite"></p>
      </section>
      <section class="player-settings" aria-label="Player privacy">
        <label class="field fog-toggle" for="hide-player-info">
          <span>Hide player information</span><input id="hide-player-info" type="checkbox" disabled>
        </label>
        <p>Show White and Black instead of current player details, including in the tournament list and match summary.</p>
        <p class="status" id="player-save-status" role="status" aria-live="polite"></p>
      </section>
      <section class="arrow-settings" aria-label="Arrow annotations">
        <label class="field fog-toggle" for="number-arrows">
          <span>Number arrows</span><input id="number-arrows" type="checkbox" disabled>
        </label>
        <p>Number drawn arrows separately for each color.</p>
        <p class="status" id="arrow-save-status" role="status" aria-live="polite"></p>
        <label class="field fog-toggle" for="persistent-markings">
          <span>Keep markings between moves</span><input id="persistent-markings" type="checkbox" checked disabled>
        </label>
        <p class="status" id="persistent-markings-save-status" role="status" aria-live="polite"></p>
        <label class="field settings-pair" for="marking-opacity">
          <span>Marking opacity <output id="marking-opacity-value" for="marking-opacity">60%</output></span>
          <input id="marking-opacity" type="range" min="50" max="90" step="1" value="60" disabled>
        </label>
        <p class="status" id="marking-save-status" role="status" aria-live="polite"></p>
        <button id="clear-markings-in-tab" type="button" disabled>Clear markings in this tab</button>
        <p class="status" id="clear-markings-feedback" role="status" aria-live="polite"></p>
      </section>
      <section class="fog-settings" aria-labelledby="fog-title">
        <h2 id="fog-title">Piece Vision Overlay</h2>
        <p>Bots, analysis, completed reviews, Rated, Daily and Learning puzzles. No fog in Rush or Battle.</p>
        <label class="field fog-toggle" for="fog-enabled">
          <span>Enable fog</span>
          <input id="fog-enabled" type="checkbox" disabled>
        </label>
        <label class="field settings-pair" for="fog-opacity">
          <span>Fog opacity <output id="fog-opacity-value" for="fog-opacity">55%</output></span>
          <input id="fog-opacity" type="range" min="20" max="80" step="1" value="55" disabled>
        </label>
        <label class="field settings-pair" for="fog-perspective">
          <span>Perspective</span>
          <select id="fog-perspective" disabled>
            <option value="auto">Auto (player / bottom)</option>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
        </label>
        <p class="status" id="fog-save-status" role="status" aria-live="polite"></p>
        <p id="fog-board-status">Auto uses your color, or the bottom side when no player color is available.</p>
        <p>Settings use Chrome Sync; no position or history storage.</p>
      </section>
`;
  globalThis.ChessSettingsView = Object.freeze({
    mount(root, options = {}) {
      root.innerHTML = markup;
      const { shortcuts, assist, fog, arrows, players } = globalThis.ChessSettingsControllers;
      shortcuts(root, options);
      assist(root);
      arrows(root, options);
      players(root);
      return fog(root, options);
    },
  });
})();
