"use strict";

(() => {
  const saved = localStorage.getItem(PROGRESS_KEY);
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    localStorage.removeItem(PROGRESS_KEY);
    let p = createProgress();
    assert(p.balance === 0 && p.data.economy.owned.includes("beginner"), "Beginner must be free");
    assert(!p.purchase("flow") && !p.equip("flow"), "Unowned or unaffordable boards must be rejected");
    assert(!p.awardPoints(NaN, "bad") && !p.awardPoints(-10, "bad"), "Invalid scores must be rejected");
    assert(p.awardPoints(1499, "score:1") && p.balance === 149, "Fractional coins must carry over");
    assert(!p.awardPoints(1499, "score:1") && p.balance === 149, "An event must not pay twice");
    assert(p.awardPoints(1, "score:2") && p.balance === 150 && p.purchase("flow"), "Purchase must deduct its exact price");
    assert(!p.purchase("flow") && p.equip("flow"), "Purchased boards must only be bought once and may be equipped");
    p = createProgress();
    assert(p.balance === 0 && p.data.economy.equipped === "flow" && p.data.economy.owned.includes("flow"),
      "Balance, ownership and equipment must persist");
    assert(!p.awardPoints(1499, "score:1"), "Duplicate credits must remain rejected after reload");
    const savedData = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    savedData.economy.owned.push("blue_hour_pro");
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(savedData));
    p = createProgress();
    assert(p.balance === 0 && !p.data.economy.owned.includes("blue_hour_pro") && p.warning,
      "Invalid purchases must not be accepted");
    savedData.economy.owned.pop();
    savedData.economy.scorePoints += 10000;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(savedData));
    p = createProgress();
    assert(p.balance === 0 && p.warning, "Score totals must match the credited events");
    assert(Object.keys(SHOP_BOARDS).length === 10 && Object.values(SHOP_BOARDS).every(item =>
      item.stats.length === 5 && item.stats.every(value => Number.isInteger(value) && value >= 1 && value <= 10)),
    "Shop must have ten boards with five valid attributes");
    assert(BOARD_TYPES.blue_hour_pro.speed > BOARD_TYPES.beginner.speed
      && BOARD_TYPES.blue_hour_pro.turn > BOARD_TYPES.beginner.turn
      && BOARD_TYPES.blue_hour_pro.pump > BOARD_TYPES.beginner.pump
      && BOARD_TYPES.blue_hour_pro.recovery > BOARD_TYPES.beginner.recovery,
    "Shop attributes must affect handling");
    function pumpCycle(type) {
      resetRideDynamics();
      Object.assign(state, { board: { ...DEFAULT_BOARD, type }, rideSpeed: 7, heading: Math.PI / 2,
        travelHeading: Math.PI / 2, rideWave: 0, yawRate: .2, tuck: 0 });
      let gain = 0;
      for (let i = 0; i < 30; i++) gain += updatePump(1 / 60, -2, -1, .3, 1, WAVE_HEIGHT) / 60;
      for (let i = 0; i < 60; i++) gain += updatePump(1 / 60, 2, -1, .3, 1, WAVE_HEIGHT) / 60;
      return gain;
    }
    assert(pumpCycle("blue_hour_pro") > pumpCycle("beginner"), "Pumping efficiency must change the actual speed gain");
    practice.active = false;
    replay.active = false;
    const before = progress.data.economy.scorePoints;
    addScore(100, "SNAP");
    assert(progress.data.economy.scorePoints === before + 100, "Actual scoring must credit coins");
    practice.active = true;
    addScore(100, "SNAP");
    practice.active = false;
    replay.active = true;
    addScore(100, "SNAP");
    replay.active = false;
    assert(progress.data.economy.scorePoints === before + 100, "Practice and replay must not credit coins");
    window.economyTestResults = "Economy, persistence, duplicate credits and board attributes passed";
  } finally {
    if (saved === null) localStorage.removeItem(PROGRESS_KEY);
    else localStorage.setItem(PROGRESS_KEY, saved);
  }
})();
