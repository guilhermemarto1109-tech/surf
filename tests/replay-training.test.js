"use strict";

// Run in an isolated game page.
(() => {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const original = replaySnapshot();
  const storedProgress = localStorage.getItem(PROGRESS_KEY);
  const oldFrames = replay.frames.slice();
  const originalAudio = oceanAudio;
  const originalEffects = soundEffectsEnabled;
  try {
    state.started = true; state.paused = false;
    replay.frames.length = 0;
    for (let i = 0; i <= 200; i++) {
      state.time = i / 10;
      state.x = i / 10;
      recordReplay();
    }
    assert(replay.frames.length > 2 && state.time - replay.frames[0].state.time <= 15, "Replay must retain at most 15 seconds");
    const position = state.x, time = state.time;
    startReplay();
    assert(replay.active, "Replay should start");
    replayFrame(.1);
    assert(Math.abs(replay.cursor - .05) < 1e-8 && Number.isFinite(state.x), "Replay should interpolate at half speed");
    $("replayPause").click();
    const cursor = replay.cursor;
    replayFrame(.1);
    assert(replay.cursor === cursor, "Paused replay must not advance");
    for (const mode of ["side", "tube", "behind"]) {
      $("replayCamera").value = mode;
      const camera = replayFrame(0);
      assert(Number.isFinite(camera.x) && Number.isFinite(camera.y) && Number.isFinite(camera.z), `${mode} replay camera`);
    }
    $("replayHideHud").click(); replayFrame(0);
    assert(document.body.classList.contains("replay-hide-hud") && !$("replayControls").hidden
      && getComputedStyle($("replayClose")).visibility === "visible", "Replay should hide the HUD without hiding its controls");
    stopReplay();
    assert(state.x === position && state.time === time && !$("hud").hidden, "Replay should restore the session");
    assert(localStorage.getItem(PROGRESS_KEY) === storedProgress, "Replay must not change progress");

    heat.active = true; heat.scores = []; heat.waveStart = 100;
    state.score = 200; finishHeatWave(); finishHeatWave();
    heat.waveStart = 200; state.score = 500; finishHeatWave();
    heat.waveStart = 500; state.score = 700; finishHeatWave();
    assert(heatTotal() === 500 && heat.scores.length === 3, "Heat should count each wave once and sum the best two");
    heat.active = false;

    for (const exercise of Object.keys(PRACTICE_TIPS)) {
      practice.active = true; practice.exercise = exercise;
      resetPractice();
      const first = [state.time, state.x, state.z, state.heading, state.riding];
      state.x += 50; resetPractice();
      assert(first.every((value, i) => value === [state.time, state.x, state.z, state.heading, state.riding][i]), `${exercise}: repeatable setup`);
      completePractice(exercise);
      assert(practice.complete, `${exercise}: objective`);
    }

    let cues = 0;
    oceanAudio = { context: { currentTime: 0 }, cueGain: { gain: {
      cancelScheduledValues() {}, setValueAtTime() { cues++; }, setTargetAtTime() {}
    } } };
    soundEffectsEnabled = false; audioEvent(1);
    assert(cues === 0, "Disabled sound effects must not emit cues");
    soundEffectsEnabled = true; audioEvent(1);
    assert(cues === 1, "Enabled sound effects should emit cues");
    window.replayTrainingTestResults = "Replay, heat, training and sound controls passed";
  } finally {
    if (replay.active) stopReplay();
    replay.frames.splice(0, replay.frames.length, ...oldFrames);
    applyReplaySnapshot(original);
    heat.active = false; practice.active = false;
    oceanAudio = originalAudio; soundEffectsEnabled = originalEffects;
    if (storedProgress === null) localStorage.removeItem(PROGRESS_KEY);
    else localStorage.setItem(PROGRESS_KEY, storedProgress);
  }
})();
