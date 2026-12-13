"use strict";

// Load in an isolated index.html page; this test changes the game state.
(() => {
  const dt = 1 / 60;
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const originalProgress = localStorage.getItem(PROGRESS_KEY);
  function setup(gap = 20, distance = 4, speed = 8, heading = Math.PI / 2) {
    keys.clear();
    configureLocation("teahupoo", 1109);
    resetRideDynamics();
    Object.assign(state, { board: { ...DEFAULT_BOARD }, sensitivity: "fast", started: true, paused: false,
      time: 20, rideWave: 0, riding: true, rideTime: 6, rideSpeed: speed, heading, tuck: 0,
      wipeoutTime: 0, returningToLineup: false, score: 0, lastTrick: "", faceMotion: 0 });
    state.x = peelPosition(0) + gap;
    state.z = waveCenter(0, state.x) + distance;
  }
  try {
    assert(Math.abs(SENSITIVITY.fast.turn / 1.75 - 1.5) < 1e-10
      && Math.abs((8 / .7) / SENSITIVITY.fast.response - .6) < 1e-10, "Steering calibration");
    for (const id of Object.keys(LOCATIONS)) {
      configureLocation(id, 1109);
      state.time = 20;
      const direction = waveDirection(0), before = peelPosition(0);
      state.time += dt;
      const peelSpeed = (peelPosition(0) - before) * direction / dt;
      assert(peelSpeed > 0 && peelSpeed < Math.min(...Object.values(BOARD_TYPES).map(board => board.speed)),
        `${id}: the peel must travel naturally below every board's maximum`);
    }

    for (const id of Object.keys(BOARD_TYPES)) {
      setup(15, 4, BOARD_TYPES[id].speed - .05);
      state.board.type = id;
      keys.add("KeyW");
      let maximum = 0;
      for (let i = 0; i < 240 && state.riding; i++) {
        update(dt);
        maximum = Math.max(maximum, state.rideSpeed);
      }
      assert(state.riding && maximum <= BOARD_TYPES[id].speed && maximum > BOARD_TYPES[id].speed - .1,
        `${id}: acceleration must respect the board's speed limit`);
    }

    setup(15, 11, 8, 1.8);
    assert(!insideBarrel(), "Approach should start outside the tube");
    let entered = false;
    for (let i = 0; i < 180 && state.riding; i++) {
      update(dt);
      if (insideBarrel()) entered = true;
    }
    assert(state.riding && entered, "A line up the face should enter the barrel");

    setup(8);
    let inTube = insideBarrel(), heldTube = false, exited = false;
    assert(inTube, "The rider should be able to enter a barrel");
    for (let i = 0; i < 720 && state.riding; i++) {
      update(dt);
      if (i === 240) heldTube = insideBarrel();
      if (inTube && !insideBarrel()) exited = true;
      inTube = insideBarrel();
    }
    assert(state.riding && heldTube && exited, "A controlled line should hold and exit the barrel");

    setup(20, 6, 8);
    const x = state.x, z = state.z, y = waterHeight(x, z);
    update(dt);
    const displacement = Math.hypot(state.x - x, state.z - z, waterHeight(state.x, state.z) - y) / dt;
    updateHud();
    assert(Math.abs(state.boardWorldSpeed - displacement) < 1e-8
      && $("speedText").textContent === `${Math.round(displacement * 3.6)} km/h`, "Speed must match world displacement");
    assert(Number($("speedMeter").getAttribute("aria-valuenow")) === Math.round(state.rideSpeed / 12.5 * 100),
      "Speed bar must use the board's wave-relative limit");

    setup(20, 6);
    Object.assign(state, { airborne: .3, airHeight: waterHeight(state.x, state.z) + 10,
      airXVelocity: 3, airZVelocity: 4, airVelocity: 2, airStartHeading: state.heading });
    update(dt);
    assert(Math.abs(state.boardWorldSpeed - Math.hypot(3, 4, 2 - 9.8 * dt)) < 1e-8,
      "Airborne speed must use all three actual velocity components");

    setup(20, 1.8, 7.3, 2.4);
    state.faceMotion = -.6; state.bottomCharge = .2;
    for (let i = 0; i < 5 && !state.airborne; i++) update(dt);
    assert(state.airborne > 0, "A moderately fast approach should launch from the expanded takeoff zone");

    setup(20, 4);
    Object.assign(state, { airborne: .3, airHeight: waterHeight(state.x, state.z) - .1,
      airVelocity: -12, airZVelocity: WAVE_SPEED, airStartHeading: state.heading });
    update(dt);
    assert(!state.riding && state.wipeoutReason === "HARD OR UNBALANCED LANDING",
      "Excessive impacts must still cause a wipeout");
    setup(20, 4);
    Object.assign(state, { airborne: .3, airHeight: waterHeight(state.x, state.z) - .1,
      airVelocity: -3, airZVelocity: WAVE_SPEED, airStartHeading: state.heading - 1.5 });
    update(dt);
    assert(!state.riding && state.wipeoutReason === "HARD OR UNBALANCED LANDING",
      "A severely misaligned landing must still cause a wipeout");
    setup(20, 4);
    Object.assign(state, { airborne: .3, airHeight: waterHeight(state.x, state.z) + 1,
      airVelocity: -1, airZVelocity: WAVE_SPEED, airStartHeading: state.heading - .5 });
    update(dt);
    assert(state.airborne > 0 && Math.abs(angleDistance(state.heading, state.airStartHeading)) < .5,
      "A nearly aligned descent should receive gentle landing assistance");
    window.surfEnhancementTestResults = "Steering, wave speed, barrel, speedometer and aerial checks passed";
  } finally {
    if (originalProgress === null) localStorage.removeItem(PROGRESS_KEY);
    else localStorage.setItem(PROGRESS_KEY, originalProgress);
  }
})();
