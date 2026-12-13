"use strict";

// Load this script in an isolated index.html page; it changes the game state.
(() => {
  const dt = 1 / 60;
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  function setup(distance = 6) {
    keys.clear();
    resetRideDynamics();
    Object.assign(state, {
      started: true, paused: false, sensitivity: "fast", time: 12, rideWave: 0, riding: true, rideTime: 6,
      heading: Math.PI / 2, rideSpeed: 8, tuck: 0, wipeoutTime: 0,
      returningToLineup: false, weightShift: 0
    });
    state.x = peelPosition(0) + 30;
    state.z = waveCenter(0, state.x) + distance;
  }
  function balanceFor(seconds) {
    for (let i = 0; i < seconds * 60; i++) updateBalance(dt);
  }

  setup();
  state.rideSpeed = 8.5;
  state.yawRate = 1.25;
  state.boardLean = .75;
  balanceFor(4);
  assert(state.imbalance < .12 && state.balancePhase === "STABLE", "Normal hard turn should remain stable");

  setup();
  state.imbalance = .96;
  state.balanceLimitTime = .5;
  for (let i = 0; i < 120 && state.riding; i++) update(dt);
  assert(state.riding && state.imbalance < .7 && state.balanceLimitTime === 0,
    "Recovering from instability should cancel the fall countdown");

  setup();
  state.imbalance = .95;
  keys.add("KeyA");
  let survivedInitialStress = false;
  for (let i = 0; i < 60 && state.riding; i++) {
    state.x = peelPosition(0) + 30;
    state.z = waveCenter(0, state.x) + 6;
    state.heading = Math.PI / 2;
    state.rideSpeed = 12.5;
    state.turnVelocity = 2;
    state.boardLean = .75;
    update(dt);
    if (i === 20) survivedInitialStress = state.riding;
  }
  assert(survivedInitialStress && !state.riding && state.wipeoutReason === "LOST BALANCE: SHARP TURN",
    "Sustained extreme stress should cause a delayed, explained wipeout");

  setup(4);
  state.imbalance = .96;
  state.airborne = .3;
  state.airHeight = waterHeight(state.x, state.z) - .1;
  state.airVelocity = -3;
  state.airZVelocity = 6;
  state.airStartHeading = state.heading;
  update(dt);
  assert(state.riding && state.imbalance <= 1 && state.imbalance > .9,
    "A gentle landing while unstable should remain recoverable");

  setup(11.9);
  state.heading = 0;
  for (let i = 0; i < 180 && state.riding; i++) update(dt);
  assert(!state.riding && state.wipeoutReason === "LOST CONTACT WITH THE WAVE",
    "Leaving the bottom of the face should end the ride");

  window.balanceTestResults = "5 balance tests passed";
})();
