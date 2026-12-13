"use strict";

(() => {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const key = "blue-hour-reduced-camera-tilt";
  const saved = localStorage.getItem(key);
  const savedCamera = localStorage.getItem("blue-hour-camera");
  try {
    configureLocation("teahupoo", 1109);
    resetRideDynamics();
    Object.assign(state, { started: true, paused: true, time: 20, riding: true, rideWave: 0,
      rideSpeed: 8, heading: Math.PI / 2, thirdPerson: false, look: 0, lookPitch: 0,
      airborne: 0, tuck: .3, barrelView: 1, wipeoutTime: 0, width: 1280, height: 720 });
    state.x = peelPosition(0) + 8;
    state.z = waveCenter(0, state.x) + 4;
    assert(insideBarrel(), "Fixture should be inside a barrel");
    const level = makeCamera(1 / 60);
    state.lookPitch = .4;
    const down = makeCamera(1 / 60);
    assert(down.horizon < level.horizon, "Looking down must lower the viewing direction");
    surfRenderer.render(down);
    const roof = cameraBarrelRoof(down.x, down.z);
    assert(roof !== null && down.y >= waterHeight(down.x, down.z) + .21 && down.y <= roof - .14,
      "First-person camera should remain between the barrel floor and roof");
    assert(Math.hypot(down.x - state.x, down.z - state.z) <= .43,
      "First-person camera should remain close to the rider");
    const checkbox = $("reducedCameraTilt");
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change"));
    assert(state.reducedCameraTilt && localStorage.getItem(key) === "on", "Reduced tilt must persist");
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event("change"));
    assert(!state.reducedCameraTilt && localStorage.getItem(key) === "off", "Normal tilt must persist");
    setCameraPreference(true);
    assert(state.thirdPerson, "Switching back to third person must remain available");
    window.povCameraTestResults = "POV look, barrel clearance, tilt preference and camera switching passed";
  } finally {
    if (saved === null) localStorage.removeItem(key);
    else localStorage.setItem(key, saved);
    if (savedCamera === null) localStorage.removeItem("blue-hour-camera");
    else localStorage.setItem("blue-hour-camera", savedCamera);
  }
})();
