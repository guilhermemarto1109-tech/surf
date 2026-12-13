"use strict";

// Load this script in an isolated index.html page; it changes the game state.
(() => {
  const dt = 1 / 60;
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  function cycle({ speed = 7, pocket = 1, slope = -1, tuck = 0, climbFrames = 30 } = {}) {
    resetRideDynamics();
    Object.assign(state, { rideSpeed: speed, heading: Math.PI / 2, yawRate: .2, tuck });
    let gain = 0;
    for (let i = 0; i < climbFrames; i++) gain += updatePump(dt, -2, slope, .3, pocket, 7) * dt;
    const compressed = state.pump.compression;
    for (let i = 0; i < 60; i++) gain += updatePump(dt, 2, slope, .3, pocket, 7) * dt;
    return { gain, compressed, extended: state.pump.compression };
  }
  const efficient = cycle(), shoulder = cycle({ pocket: .1 }), flat = cycle({ slope: 0 });
  assert(efficient.gain > .5 && efficient.compressed > .4 && efficient.extended < .02,
    "A timed climb and descent should compress, extend and gain speed");
  assert(shoulder.gain > 0 && shoulder.gain < efficient.gain && flat.gain < 0,
    "Wave energy should limit pumping and a flat section should not provide a boost");
  assert(cycle({ climbFrames: 5 }).gain < 0, "A premature reversal should lose a little speed");
  assert(cycle({ speed: 12.4 }).gain < efficient.gain * .05, "Gains should diminish near the speed limit");
  assert(cycle({ speed: 12.5 }).gain === 0, "Pumping should add no speed at the limit");
  assert(cycle({ tuck: 1 }).gain < efficient.gain * .1, "A held tuck should restrict leg extension");
  resetRideDynamics();
  Object.assign(state, { rideSpeed: 7, heading: Math.PI / 2, yawRate: .2, tuck: 0 });
  let noCycleGain = 0;
  for (let i = 0; i < 60; i++) noCycleGain += updatePump(dt, -2, -1, .3, 1, 7) * dt;
  assert(noCycleGain === 0, "A sustained climb without a descent must not generate speed");

  function ride(withPumping) {
    keys.clear();
    resetRideDynamics();
    Object.assign(state, {
      sensitivity: "fast", started: true, paused: false, time: 12, rideWave: 0,
      riding: true, rideTime: 6, rideSpeed: 7, heading: Math.PI / 2, tuck: 0,
      wipeoutTime: 0, returningToLineup: false, score: 0, faceMotion: 0
    });
    state.x = peelPosition(0) + 25;
    state.z = waveCenter(0, state.x) + 3.8;
    const original = updatePump;
    if (!withPumping) updatePump = () => 0;
    let releases = 0, previousPhase = "idle", maxCrouch = 0;
    try {
      for (let i = 0; i < 240 && state.riding; i++) {
        const phase = i % 65;
        keys.delete("KeyA");
        keys.delete("KeyD");
        if (phase < 5 || phase >= 60) keys.add("KeyA");
        if (phase >= 25 && phase < 35) keys.add("KeyD");
        update(dt);
        maxCrouch = Math.max(maxCrouch, state.bodyCrouch);
        if (state.pump.phase === "release" && previousPhase !== "release") releases++;
        previousPhase = state.pump.phase;
      }
    } finally {
      updatePump = original;
    }
    return { speed: state.rideSpeed, riding: state.riding, releases, maxCrouch };
  }
  const pumped = ride(true), baseline = ride(false);
  assert(pumped.riding && pumped.releases >= 2 && pumped.speed > 7 && pumped.speed > baseline.speed + .5,
    "Steering through real wave cycles should produce a useful, controlled speed gain");
  assert(pumped.maxCrouch > baseline.maxCrouch + .08,
    "The detected pump should compress the rider's pose");

  resetRideDynamics();
  Object.assign(state.pump, { phase: "release", compression: .5, penalty: .1 });
  Object.assign(state, { started: true, paused: false, riding: true, airborne: .2,
    airVelocity: 1, airHeight: waterHeight(state.x, state.z) + 2, wipeoutTime: 0 });
  update(dt);
  assert(state.pump.phase === "idle" && state.pump.penalty === 0 && state.pump.compression < .5,
    "An aerial should cancel pumping and release the pose");
  resetRideDynamics();
  assert(state.pump.compression === 0 && state.pump.penalty === 0 && state.pump.phase === "idle",
    "A new ride should not inherit the previous pump");
  window.pumpingTestResults = "11 pumping checks passed";
})();
