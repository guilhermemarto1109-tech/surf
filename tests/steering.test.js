"use strict";

// Load this script in an isolated index.html page; it changes the game state.
(() => {
  const dt = 1 / 60;
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  function setup(mode, distance = 6, heading = Math.PI / 2, speed = 8) {
    keys.clear();
    resetRideDynamics();
    Object.assign(state, {
      sensitivity: mode, started: true, paused: false, time: 12, rideWave: 0,
      riding: true, rideTime: 6, rideSpeed: speed, heading, tuck: 0,
      wipeoutTime: 0, returningToLineup: false, score: 0, lastTrick: "", faceMotion: 0
    });
    state.x = peelPosition(0) + 35;
    state.z = waveCenter(0, state.x) + distance;
  }
  function fixedFaceStep(speed = 8) {
    state.x = peelPosition(0) + 35;
    state.z = waveCenter(0, state.x) + 6;
    state.heading = Math.PI / 2;
    state.rideSpeed = speed;
    update(dt);
  }
  function response(mode) {
    setup(mode);
    keys.add("KeyA");
    fixedFaceStep();
    const first = state.yawRate;
    for (let i = 1; i < 24; i++) fixedFaceStep();
    const turn = state.yawRate;
    keys.delete("KeyA");
    keys.add("KeyD");
    let reversal = 0;
    while (state.yawRate > 0 && reversal < 60) {
      fixedFaceStep();
      reversal++;
    }
    return { first, turn, reversal };
  }
  const normal = response("normal"), fast = response("fast"), pro = response("pro");
  assert(normal.first > 0 && normal.first < fast.first && fast.first < pro.first,
    "Initial rotation must be progressive and increase with sensitivity");
  assert(normal.turn < fast.turn && fast.turn < pro.turn
    && normal.reversal > fast.reversal && fast.reversal > pro.reversal,
  "Higher sensitivities must turn and change rails faster");

  for (const mode of ["fast", "pro"]) {
    setup(mode);
    keys.add("KeyA");
    for (let i = 0; i < 180 && state.riding; i++) fixedFaceStep();
    assert(state.riding && state.imbalance < .12, `${mode}: ordinary aggressive turns should remain stable`);

    setup(mode, 7, .6, 8);
    keys.add("KeyA");
    for (let i = 0; i < 120 && state.riding && !state.lastTrick.includes("BOTTOM TURN"); i++) update(dt);
    assert(state.riding && state.lastTrick.includes("BOTTOM TURN"), `${mode}: bottom turn`);

    setup(mode, 2, 1.65, 8);
    keys.add("KeyD");
    for (let i = 0; i < 120 && state.riding && !state.lastTrick.includes("SNAP"); i++) update(dt);
    assert(state.riding && state.lastTrick.includes("SNAP") && state.snapSpray > 0, `${mode}: snap`);

    setup(mode, 6, Math.PI / 2, 10);
    keys.add("KeyA");
    let cutbackStartX = null, cutbackStartGap = null;
    for (let i = 0; i < 240 && state.riding && !state.lastTrick.includes("CUTBACK"); i++) {
      if (i === 50) keys.delete("KeyA");
      update(dt);
      if (state.cutbackStart && cutbackStartX === null) {
        cutbackStartX = state.cutbackStart.x;
        cutbackStartGap = state.cutbackStart.gap;
      }
    }
    assert(state.riding && state.lastTrick.includes("CUTBACK") && cutbackStartX !== null
      && state.x < cutbackStartX - 2.5 && waveSection(0, state.x).gap < cutbackStartGap - 2.5,
    `${mode}: cutback must travel back towards the wave's energy`);
  }

  setup("fast", 1.2, 2.7, 11);
  state.faceMotion = -.8;
  state.bottomCharge = .6;
  update(dt);
  assert(state.airborne > 0 && state.airVelocity > 6.1, "A fast climb should produce a stronger aerial impulse");
  for (let i = 0; i < 180 && state.riding && state.airborne > 0; i++) update(dt);
  assert(state.riding && state.lastTrick.includes("AERIAL"), "An aligned aerial should be landable");
  window.steeringTestResults = "8 steering and manoeuvre tests passed";
})();
