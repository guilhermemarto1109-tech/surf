"use strict";

// Load this script in an isolated index.html page; it changes the game state.
(() => {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const keysToRestore = [PROGRESS_KEY, "blue-hour-camera-drops"];
  const saved = keysToRestore.map(key => localStorage.getItem(key));
  try {
    setCameraDrops(true);
    lensEffect.emit(1.5);
    const holder = $("lensDrops");
    const shown = () => [...holder.children].filter(element => !element.hidden).length;
    assert(shown() > 0 && shown() <= 16, "Droplets should be emitted within the pool limit");
    setCameraDrops(false);
    const count = holder.childElementCount;
    lensEffect.emit(2); lensEffect.update(1);
    assert(shown() === 0 && holder.hidden && holder.childElementCount === count, "Disabled droplets must clear and not emit");
    setCameraDrops(true); lensEffect.emit(1);
    assert(shown() > 0, "Droplets should resume after re-enabling");

    localStorage.setItem(PROGRESS_KEY, "{bad");
    const fallback = createProgress();
    assert(fallback.data.xp === 0 && fallback.warning, "Corrupt progress should recover safely");
    localStorage.removeItem(PROGRESS_KEY);
    const p = createProgress();
    p.catchWave();
    for (let i = 0; i < 3; i++) p.trick("SNAP", 150, i, 150 * (i + 1));
    p.trick("AERIAL", 400, 4, 1050);
    for (let i = 1; i <= 5; i++) p.barrel(i, 1050);
    p.cleanRide();
    const loaded = createProgress();
    assert(loaded.level >= 5 && Object.keys(CHALLENGES).every(id => loaded.data.completed.includes(id)),
      "Challenges, XP and levels should persist");
    assert(loaded.data.records.score === 1050 && loaded.data.records.barrel === 5, "Records should persist");

    const boardLengths = [];
    for (const id of Object.keys(BOARD_TYPES)) {
      const board = makeBoard({ ...DEFAULT_BOARD, type: id });
      board.children[0].geometry.computeBoundingBox();
      const bounds = board.children[0].geometry.boundingBox;
      boardLengths.push(bounds.max.z - bounds.min.z);
      assert(board.children.length === BOARD_TYPES[id].fins + 1, `${id}: fin count`);
      board.userData.dispose();
    }
    assert(new Set(boardLengths.slice(0, 4).map(value => value.toFixed(2))).size === 4, "Legacy board geometries must differ");
    assert(new Set(boardLengths.slice(4).map(value => value.toFixed(2))).size === 10, "Shop board geometries must differ");

    const snapshots = [];
    for (const id of Object.keys(LOCATIONS)) {
      configureLocation(id, 1109);
      state.time = 12;
      state.x = peelPosition(0) + waveDirection(0) * 15;
      state.z = waveCenter(0, state.x) + FACE_WIDTH * .3;
      const section = waveSection(0, state.x);
      const point = tubePoint(0, state.x, .55 * .7);
      assert(Math.abs(point.y - waterHeight(point.x, point.z)) < 1e-8, `${id}: visible and physical wave surfaces`);
      snapshots.push({ id, height: section.height, direction: waveDirection(0) });
    }
    assert(snapshots.find(item => item.id === "nazare").height > snapshots.find(item => item.id === "teahupoo").height * 2,
      "Nazaré should have much larger waves");
    assert(snapshots.find(item => item.id === "pipeline").direction !== snapshots.find(item => item.id === "teahupoo").direction,
      "Locations should have distinct peel directions");
    configureLocation("teahupoo", 1234);
    const seedA = waveSection(1, 0).height;
    configureLocation("teahupoo", 4321);
    const seedB = waveSection(1, 0).height;
    configureLocation("teahupoo", 1234);
    assert(seedA !== seedB && seedA === waveSection(1, 0).height, "Wave seeds must vary and reproduce the wave");
    window.featureTestResults = "Camera, progress, boards and locations passed";
  } finally {
    keysToRestore.forEach((key, index) => {
      if (saved[index] === null) localStorage.removeItem(key); else localStorage.setItem(key, saved[index]);
    });
  }
})();
