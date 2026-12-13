"use strict";

// Load in an isolated index.html page; this test changes the game state.
(() => {
  const dt = 1 / 60;
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const savedProgress = localStorage.getItem(PROGRESS_KEY);
  function setup(type = "shortboard", speed = 8) {
    configureLocation("teahupoo", 1109);
    keys.clear();
    resetRideDynamics();
    Object.assign(state, { board: { ...DEFAULT_BOARD, type }, sensitivity: "fast", started: true,
      paused: false, time: 12, rideWave: 0, riding: true, rideTime: 6, rideSpeed: speed,
      heading: Math.PI / 2, tuck: 0, wipeoutTime: 0, returningToLineup: false,
      score: 0, lastTrick: "", faceMotion: 0 });
    state.x = peelPosition(0) + 35;
    state.z = waveCenter(0, state.x) + 6;
  }
  try {
    setup();
    keys.add("KeyA");
    const heading = state.heading, x = state.x;
    update(dt);
    const noseTurn = angleDistance(state.heading, heading);
    const travelTurn = angleDistance(state.travelHeading, heading);
    assert(noseTurn > 0 && travelTurn > 0 && travelTurn < noseTurn,
      "The moving direction must follow the nose progressively");
    assert(state.x > x && state.x - x > state.rideSpeed * dt * .9,
      "Turning must continue moving the board along a real path");
    for (let i = 0; i < 10; i++) update(dt);
    const previousVelocity = state.travelHeading;
    keys.delete("KeyA");
    keys.add("KeyD");
    update(dt);
    assert(angleDistance(state.travelHeading, previousVelocity) > 0,
      "The velocity must not reverse instantly during a rail change");

    setup();
    state.heading = Math.PI / 2 + .6;
    state.travelHeading = Math.PI / 2;
    const originalDrag = BOARD_HANDLING.lateralDrag;
    const startSpeed = state.rideSpeed;
    update(dt);
    const withDrag = state.rideSpeed;
    setup();
    state.heading = Math.PI / 2 + .6;
    state.travelHeading = Math.PI / 2;
    try {
      BOARD_HANDLING.lateralDrag = 0;
      update(dt);
      assert(withDrag < state.rideSpeed && withDrag < startSpeed,
        "Water resistance must dissipate speed when the rail slips");
    } finally {
      BOARD_HANDLING.lateralDrag = originalDrag;
    }

    setup("gun", 8);
    keys.add("KeyA");
    for (let i = 0; i < 8; i++) update(dt);
    const gunTurn = Math.abs(angleDistance(state.heading, Math.PI / 2));
    const gunRiding = state.riding;
    setup("shortboard", 8);
    keys.add("KeyA");
    for (let i = 0; i < 8; i++) update(dt);
    const shortboardTurn = Math.abs(angleDistance(state.heading, Math.PI / 2));
    assert(gunRiding && state.riding && gunTurn < shortboardTurn,
      "The gun must remain less manoeuvrable than the shortboard");

    function timedTurn(step) {
      setup();
      const start = state.x;
      keys.add("KeyA");
      for (let i = 0; i < Math.round(.2 / step); i++) update(step);
      return { x: state.x - start, heading: state.heading, travel: state.travelHeading };
    }
    const fine = timedTurn(1 / 120), coarse = timedTurn(1 / 30);
    assert(Math.abs(fine.x - coarse.x) < .15
      && Math.abs(angleDistance(fine.travel, coarse.travel)) < .12,
    "Turning should remain similar at different frame rates");

    setup();
    Object.assign(state, { airborne: .3, airHeight: waterHeight(state.x, state.z) - .1,
      airVelocity: -3, airXVelocity: 4, airZVelocity: WAVE_SPEED + 1,
      airStartHeading: state.heading });
    update(dt);
    assert(state.riding && state.airborne === 0, "A mild landing should succeed");
    const relativeZ = state.airZVelocity - waveVelocity(state.rideWave, state.x, state.airXVelocity);
    assert(Math.abs(state.rideSpeed - Math.hypot(state.airXVelocity, relativeZ)) < 1e-8
      && Math.abs(angleDistance(state.travelHeading, Math.atan2(state.airXVelocity, relativeZ))) < 1e-8,
    "Landing must retain horizontal velocity relative to the moving wave");
    window.boardPhysicsTestResults = "Momentum, rail reversal, resistance and landing checks passed";
  } finally {
    if (savedProgress === null) localStorage.removeItem(PROGRESS_KEY);
    else localStorage.setItem(PROGRESS_KEY, savedProgress);
  }
})();
