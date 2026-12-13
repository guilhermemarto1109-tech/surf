"use strict";

// Load in an isolated index.html page; this test changes the game state.
(() => {
  const dt = 1 / 60;
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  function setup() {
    configureLocation("teahupoo", 1109);
    keys.clear();
    passedWaves.clear();
    resetRideDynamics();
    cameraRig = null;
    Object.assign(state, { started: true, paused: false, riding: false, thirdPerson: true, time: 20,
      speed: 0, heading: Math.PI, duck: 0, duckDepth: 0, duckPitch: 0, washRemaining: 0,
      washDrag: 0, wipeoutTime: 0, returningToLineup: false, lastWave: null });
    state.x = peelPosition(0) + 10;
    state.z = waveCenter(0, state.x) + 5;
  }
  function passage(pressAt) {
    setup();
    const startZ = state.z;
    let impact = null, cameraBelow = false, maxDepth = 0, movedBeforeImpact = false;
    for (let i = 0; i < 420; i++) {
      if (i >= pressAt && i < 100) keys.add("ShiftLeft"); else keys.delete("ShiftLeft");
      update(dt);
      const camera = makeCamera(dt);
      cameraBelow ||= camera.y < waterHeight(camera.x, camera.z) - .1;
      maxDepth = Math.max(maxDepth, state.duckDepth);
      if (!impact && passedWaves.has(0)) {
        impact = { depth: state.duckDepth, remaining: state.washRemaining, z: state.z, notice: state.notice };
        movedBeforeImpact = Math.abs(state.z - startZ) > .01;
      }
    }
    return { startZ, impact, cameraBelow, maxDepth, movedBeforeImpact, endZ: state.z, depth: state.duckDepth };
  }
  const good = passage(0);
  assert(good.impact && good.impact.depth >= 1.65 && good.impact.remaining === 0
    && good.impact.notice.includes("DUCK DIVE PERFEITO"), "A timely dive must pass under the wave");
  assert(good.maxDepth > 2 && good.cameraBelow && good.depth < .01
    && Math.abs(good.endZ - good.startZ) < .1, "The diver and camera must submerge and resurface without drifting");
  const late = passage(42);
  assert(late.impact && late.impact.depth < 1.65 && late.impact.remaining > 0 && late.impact.remaining < 10,
    "A late dive must incur a reduced push");
  const missed = passage(9999);
  assert(missed.impact && missed.impact.notice.includes("APANHADO PELA ONDA") && !missed.movedBeforeImpact,
    "A missed wave must begin its push at impact, without teleporting");
  assert(Math.abs((missed.startZ - missed.endZ) - 10) < .05, "The wave must push about ten metres");
  state.z = waveCenter(0, state.x) + .1;
  for (let i = 0; i < 30; i++) update(dt);
  assert(state.washRemaining === 0, "One wave must not push the player twice");
  setup();
  updateHud();
  assert($("waveInstruction").textContent === "SHIFT PARA DUCK DIVE", "Approaching waves must display the warning");
  window.duckDiveTestResults = "Duck dive, late dive, wash, camera and recovery checks passed";
})();
