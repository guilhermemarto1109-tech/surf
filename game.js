"use strict";

const canvas = document.getElementById("ocean");
const preview = document.getElementById("wavePreview");
const previewContext = preview.getContext("2d");
let ctx = previewContext;
let surfRenderer = null;
const $ = id => document.getElementById(id);
const keys = new Set();
const TAU = Math.PI * 2;
let WAVE_SPEED = 6.6;
const WAVE_SPACING = 88;
const WAVE_ORIGIN = -32;
let WAVE_HEIGHT = 7.4;
let FACE_WIDTH = 12;
let LIP_REACH = 10.5;
const RIDER_EYE_HEIGHT = 1.35;
let PEEL_SPEED = 4.8;
const PEAK_X = -55;
const RIDE_SPEED = 8.4;
const PADDLE_OUT_DISTANCE = 22;
const SENSITIVITY = {
  normal: { turn: 2.1, response: 5 / .42 },
  fast: { turn: 2.625, response: 8 / .42 },
  pro: { turn: 3.045, response: 10 / .42 }
};
const BOARD_HANDLING = {
  angularAcceleration: 300, angularDamping: 14, railResponse: 15,
  maxLean: .85, tuckLean: .5, postureRecovery: 8,
  gripLow: 12, gripHigh: 7, lateralDrag: .35
};
const wakeTrail = [];
const boardSplashes = [];
const passedWaves = new Set();
const lensEffect = createLensEffect(document.getElementById("lensDrops"));
const progress = createProgress();
const scoreSessionId = typeof crypto !== "undefined" && crypto.randomUUID
  ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
let scoreEvent = 0;
let cameraDropsEnabled = true, lastLensBarrel = -Infinity;
const state = {
  started: false, paused: false, thirdPerson: true, reducedCameraTilt: false, sensitivity: "fast", graphicsQuality: "auto", volume: .25, board: { ...DEFAULT_BOARD }, location: "teahupoo", waveSeed: 1109, time: 0, x: 0, z: 0, heading: 0, look: 0, lookPitch: 0,
  speed: 0, riding: false, rideWave: 0, rideTime: 0, airborne: 0, boardWorldSpeed: 0,
  airHeight: 0, airVelocity: 0, airXVelocity: 0, airZVelocity: 0, airStartHeading: 0,
  duck: 0, duckDepth: 0, duckPitch: 0, washRemaining: 0, tuck: 0, barrelView: 0, score: 0, barrelTime: 0, barrelAward: 0, trickCooldown: 0,
  lastWave: null, notice: "", noticeUntil: 0, lastTrick: "Make it your own.",
  trickMotion: 0, faceMotion: 0, rideSpeed: RIDE_SPEED,
  turnVelocity: 0, yawRate: 0, travelHeading: null, boardLean: 0, boardPitch: 0, boardRoll: 0, bodyCrouch: 0, weightShift: 0,
  pump: { phase: "idle", distance: 0, quality: 0, time: 0, compression: 0, efficiency: 0, penalty: 0 },
  imbalance: 0, balanceCause: "STABLE", balanceRecovering: false, balancePhase: "STABLE", balanceLimitTime: 0,
  wipeoutReason: "CAUGHT IN THE WHITEWATER",
  landingDrag: 0, washDrag: 0, faceExitDistance: 0,
  bottomCharge: 0, bottomTurn: 0, bottomAwarded: false,
  crestTurn: 0, crestApproach: 0, shoulderReady: false, cutbackStart: null, snapSpray: 0, snapOrigin: null,
  wipeoutTime: 0, returningToLineup: false, returnZ: 0,
  dragX: null, dragY: null, width: 0, height: 0, dpr: 1
};
const heat = { active: false, remaining: 0, scores: [], waveStart: null };
const heatRecordKey = "blue-hour-heat-record";
let heatRecord = 0;
try {
  const saved = Number(localStorage.getItem(heatRecordKey));
  if (Number.isFinite(saved) && saved >= 0) heatRecord = saved;
} catch (error) {
  console.warn("Unable to load solo heat record", error);
}
const practice = { active: false, exercise: "", complete: false };
const PRACTICE_TIPS = {
  catch: "Paddle towards shore and press Space as the wave reaches you.",
  pump: "Climb and descend smoothly to extend your legs and gain speed.",
  bottom: "Descend, then carve back up the face.",
  cutback: "Travel down the line, then carve back towards the pocket.",
  snap: "Climb to the crest and turn back down.",
  air: "Build speed, descend and climb towards the lip.",
  land: "Launch from the lip, then steady your board for landing.",
  barrel: "Steer under the lip and hold your line.",
  dive: "Hold Shift early enough to pass beneath the wave."
};
function completePractice(exercise) {
  if (!practice.active || practice.exercise !== exercise || practice.complete) return;
  practice.complete = true;
  $("practiceText").textContent = `COMPLETE · ${PRACTICE_TIPS[exercise]}`;
}
function finishHeatWave() {
  if (!heat.active || heat.waveStart === null) return;
  const score = Math.max(0, state.score - heat.waveStart);
  if (score > 0) heat.scores.push(score);
  heat.waveStart = null;
}
function heatTotal() {
  return heat.scores.slice().sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0);
}
function finishHeat() {
  finishHeatWave();
  heat.active = false;
  $("heatHud").hidden = true;
  const total = heatTotal();
  if (total > heatRecord) {
    heatRecord = total;
    saveSetting(heatRecordKey, String(heatRecord));
  }
  notice(`<b>HEAT COMPLETE</b>\nBEST TWO WAVES: ${total} · RECORD: ${heatRecord}`, 6);
}

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function angleDistance(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
function waveCenter(index, x) {
  return index * WAVE_SPACING + state.time * WAVE_SPEED + WAVE_ORIGIN
    + Math.sin(x * .018 + index) * 2.2
    + Math.sin(x * .09 - state.time * .8 + index) * .45
    + .3 * waveVariation(index, 1) * Math.sin(state.time * .6);
}
function waveVelocity(index, x, xVelocity) {
  const ripple = x * .09 - state.time * .8 + index;
  return WAVE_SPEED - .36 * Math.cos(ripple) + .18 * waveVariation(index, 1) * Math.cos(state.time * .6)
    + xVelocity * (.0396 * Math.cos(x * .018 + index) + .0405 * Math.cos(ripple));
}
function nearestWave(x, z) {
  const approximate = Math.round((z - state.time * WAVE_SPEED - WAVE_ORIGIN) / WAVE_SPACING);
  let best = null;
  for (let i = approximate - 1; i <= approximate + 1; i++) {
    const distance = z - waveCenter(i, x);
    if (!best || Math.abs(distance) < Math.abs(best.distance)) best = { index: i, distance };
  }
  return best;
}
function incomingWave(x, z) {
  const approximate = Math.round((z - state.time * WAVE_SPEED - WAVE_ORIGIN) / WAVE_SPACING);
  let best = null;
  for (let i = approximate - 2; i <= approximate + 1; i++) {
    const distance = z - waveCenter(i, x);
    if (distance >= -1 && (!best || distance < best.distance)) best = { index: i, distance };
  }
  return best;
}
function canCatch(wave) {
  return !state.returningToLineup && state.wipeoutTime <= 0 && state.duckDepth < .3 && state.washRemaining < .1 && wave.distance > -1 && wave.distance < FACE_WIDTH - 1
    && state.speed > 1.15 && Math.cos(state.heading) > 0.55 && state.duck < 0.2
    && waveSection(wave.index, state.x).foam < .12;
}
function smoothstep(a, b, value) {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function waveAge(index) {
  return state.time + index * WAVE_SPACING / WAVE_SPEED;
}
function waveDirection(index) {
  const direction = LOCATIONS[state.location].direction;
  return waveVariation(index, 3) < -.8 ? -direction : direction;
}
function peelPosition(index) {
  const age = Math.max(0, waveAge(index));
  const phase = index * .7;
  const direction = waveDirection(index);
  return direction * (PEAK_X + PEEL_SPEED * (1 + .06 * waveVariation(index, 4)) * age
    + 2.2 * (Math.sin(age * .18 + phase) - Math.sin(phase)));
}
function waveSection(index, x) {
  const age = waveAge(index);
  const direction = waveDirection(index);
  const gap = (x - peelPosition(index)) * direction;
  const swell = .93 + .07 * Math.sin(index * 2.17 + .4);
  const growth = .82 + .18 * smoothstep(0, 9, age);
  const irregularity = Math.sin(x * .043 + index * 1.7 - state.time * .24);
  const breathing = Math.sin(age * .16 + waveVariation(index, 9) * Math.PI);
  let height = WAVE_HEIGHT * swell * growth * (1 + .055 * irregularity + .07 * waveVariation(index, 5) + .025 * breathing);
  if (age <= 0) return { gap, foam: 0, curl: 0, height, reach: 0, exitLift: 0, closing: 0 };
  const barrelLength = Math.min(LOCATIONS[state.location].length * (1 + .08 * waveVariation(index, 6)), 4 + age * 5);
  const shoulderStart = Math.max(4, barrelLength - 20);
  height *= 1 - .38 * smoothstep(shoulderStart, barrelLength + 18, gap);
  const curl = smoothstep(0, 1.5, age) * smoothstep(-6, 0, gap)
    * (1 - smoothstep(shoulderStart, barrelLength + 8, gap));
  return {
    gap,
    foam: (1 - smoothstep(-6, 0, gap)) * smoothstep(-3, 3, x * direction - PEAK_X),
    curl,
    height,
    closing: 1 - smoothstep(.5, 4.5, gap),
    exitLift: 4 * smoothstep(Math.max(5, barrelLength - 40), Math.max(12, barrelLength - 15), gap),
    reach: LIP_REACH * curl * (1 + .08 * irregularity + .07 * waveVariation(index, 7) + .035 * breathing)
  };
}
function waveFaceHeight(distance, section) {
  const height = section.height * (1 - .5 * section.foam);
  if (distance < 0) return height * Math.exp(-Math.pow(distance / 3, 2));
  return height * (1 - smoothstep(0, FACE_WIDTH * .48, distance));
}
function lipHeight(t, roll, section) {
  const height = section.height * (1 - .5 * section.foam);
  return Math.max(.15, height + section.curl * ((1.1 + roll * .18) * Math.sin(Math.PI * t) * (1 + .25 * (t - .5))
    - (height - .15) * smoothstep(.6, 1, t)
    + section.exitLift * smoothstep(.7, 1, t)
    - height * .55 * section.closing * smoothstep(.4, .8, t)));
}
function lipDistance(t, section) {
  return section.reach * (1 - Math.cos(Math.PI * t)) / 2;
}
function waterChop(x, z) {
  return LOCATIONS[state.location].chop * (Math.sin(x * .18 + z * .13 + state.time * 1.1) * .18
    + Math.sin(z * .33 - state.time * 1.5 + x * .11) * .09
    + Math.sin(x * .7 + z * .53 - state.time * 2.2) * .035);
}
function tubePoint(index, x, position, section = waveSection(index, x),
  center = waveCenter(index, x), roll = Math.sin(x * .16 - state.time * 1.3 + index)) {
  let distance, y;
  if (position <= .55) {
    const t = position / .55;
    distance = FACE_WIDTH * (1 - t);
    y = waveFaceHeight(distance, section);
  } else {
    const t = (position - .55) / .45;
    distance = lipDistance(t, section);
    y = lipHeight(t, roll, section);
  }
  const z = center + distance;
  return { x, y: y + waterChop(x, z) * (1 + section.foam), z };
}
function waterHeight(x, z) {
  const wave = nearestWave(x, z);
  const d = wave.distance;
  const section = waveSection(wave.index, x);
  const crest = waveFaceHeight(d, section);
  return crest + waterChop(x, z) * (1 + section.foam);
}
function riderEyeHeight() {
  return RIDER_EYE_HEIGHT - state.tuck * .75;
}
function waveLipHeight(index, x, z, section = waveSection(index, x)) {
  const d = z - waveCenter(index, x);
  const reach = section.reach;
  if (section.gap <= 0 || reach < .5 || d <= 0 || d >= reach) return null;
  const t = Math.acos(1 - 2 * d / reach) / Math.PI;
  const roll = Math.sin(x * .16 - state.time * 1.3 + index);
  return lipHeight(t, roll, section) + waterChop(x, z) * (1 + section.foam);
}
function insideBarrel() {
  if (!state.riding || state.airborne > 0) return false;
  const lip = waveLipHeight(state.rideWave, state.x, state.z);
  if (lip === null) return false;
  return waterHeight(state.x, state.z) + riderEyeHeight() < lip - .05;
}
function resize() {
  state.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  if (surfRenderer) surfRenderer.resize(state.width, state.height, state.dpr);
}
function notice(text, duration = 2) {
  state.notice = text;
  state.noticeUntil = state.time + duration;
}
function addScore(points, label) {
  state.score += points;
  if (!practice.active && !replay.active) progress.awardPoints(points, `${scoreSessionId}:${++scoreEvent}`);
  progress.trick(label, points, state.time, state.score);
  audioEvent(label === "AERIAL" ? .8 : .45);
  if (label === "BOTTOM TURN") completePractice("bottom");
  if (label === "CUTBACK") completePractice("cutback");
  if (label === "SNAP") completePractice("snap");
  if (label === "AERIAL") completePractice("land");
  state.lastTrick = `${label}  +${points}`;
  notice(`<b>${label}</b>\n+${points} POINTS`, 1.6);
}
function addBoardSplash(intensity) {
  boardSplashes.push({ x: state.x, z: state.z, y: waterHeight(state.x, state.z),
    time: state.time, intensity: clamp(intensity, .3, 1.5) });
  lensEffect.emit(intensity * .7);
  if (boardSplashes.length > 4) boardSplashes.shift();
}
function resetRideDynamics() {
  state.airborne = 0;
  state.boardWorldSpeed = 0;
  state.airHeight = 0;
  state.airVelocity = 0;
  state.airXVelocity = 0;
  state.airZVelocity = 0;
  state.turnVelocity = 0;
  state.yawRate = 0;
  state.travelHeading = null;
  state.boardLean = 0;
  state.boardPitch = 0;
  state.boardRoll = 0;
  state.bodyCrouch = 0;
  state.weightShift = 0;
  Object.assign(state.pump, { phase: "idle", distance: 0, quality: 0, time: 0, compression: 0, efficiency: 0, penalty: 0 });
  state.imbalance = 0;
  state.balanceCause = "STABLE";
  state.balanceRecovering = false;
  state.balancePhase = "STABLE";
  state.balanceLimitTime = 0;
  state.landingDrag = 0;
  state.faceExitDistance = 0;
  state.bottomCharge = 0;
  state.bottomTurn = 0;
  state.bottomAwarded = false;
  state.crestTurn = 0;
  state.crestApproach = 0;
  state.shoulderReady = false;
  state.cutbackStart = null;
  state.snapSpray = 0;
  state.snapOrigin = null;
  state.trickCooldown = 0;
}
function resetPosition() {
  if (state.returningToLineup || state.wipeoutTime > 0) {
    notice("<b>Back outside first.</b>\nPADDLE OUT TO REACH THE LINEUP", 2);
    return;
  }
  if (state.riding && state.rideTime >= 5 && state.airborne <= 0) progress.cleanRide();
  finishHeatWave();
  state.x = 0;
  state.z = waveCenter(Math.floor((state.z - state.time * WAVE_SPEED - WAVE_ORIGIN) / WAVE_SPACING), 0) + 32;
  state.heading = 0;
  state.look = 0;
  state.speed = 0;
  state.washDrag = 0;
  state.washRemaining = 0;
  state.riding = false;
  resetRideDynamics();
  state.duck = 0;
  state.duckDepth = 0;
  state.duckPitch = 0;
  state.tuck = 0;
  state.barrelView = 0;
  state.faceMotion = 0;
  state.rideSpeed = RIDE_SPEED;
  state.lastWave = null;
  passedWaves.clear();
  wakeTrail.length = 0;
  boardSplashes.length = 0;
  notice("<b>Back in the lineup</b>\nPADDLE FOR THE NEXT SWELL", 2.4);
}
function start() {
  const firstStart = !state.started;
  state.started = true;
  state.paused = false;
  startOceanAudio();
  $("intro").hidden = true;
  $("hud").hidden = false;
  if (firstStart) notice("<b>Here comes a wave.</b>\nHOLD W TO PADDLE TOWARD SHORE", 3);
}
function popUp() {
  if (!state.started || state.paused || state.riding || state.duck > 0.2 || state.duckDepth > .3 || state.washRemaining > .1) return;
  if (state.returningToLineup || state.wipeoutTime > 0) {
    notice("<b>Paddle back out.</b>\nREACH THE LINEUP BEFORE CATCHING ANOTHER WAVE", 2.5);
    return;
  }
  const wave = nearestWave(state.x, state.z);
  if (canCatch(wave)) {
    progress.catchWave();
    if (heat.active) heat.waveStart = state.score;
    completePractice("catch");
    state.riding = true;
    state.rideWave = wave.index;
    state.rideTime = 0;
    state.barrelTime = 0;
    state.barrelAward = 0;
    state.look = 0;
    state.faceMotion = 0;
    state.rideSpeed = state.speed;
    resetRideDynamics();
    wakeTrail.length = 0;
    boardSplashes.length = 0;
    notice("<b>You're on!</b>\nW ACCELERATE · S BRAKE · A / D STEER", 2.5);
  } else {
    notice("PADDLE SHOREWARD AS THE WAVE REACHES YOU", 1.8);
  }
}
function wipeout(reason = "CAUGHT IN THE WHITEWATER") {
  audioEvent(1);
  finishHeatWave();
  lensEffect.emit(1.5);
  state.riding = false;
  state.wipeoutTime = 2.4;
  state.returningToLineup = true;
  state.returnZ = state.z - PADDLE_OUT_DISTANCE;
  state.lastWave = state.rideWave;
  state.heading = Math.PI;
  state.look = 0;
  state.speed = 0;
  state.washDrag = 0;
  state.wipeoutReason = reason;
  resetRideDynamics();
  state.balancePhase = "FALL";
  state.tuck = 0;
  state.barrelView = 0;
  state.faceMotion = 0;
  state.barrelTime = 0;
  state.barrelAward = 0;
  keys.clear();
  notice(`<b>Wipeout!</b>\n${reason}`, 2.4);
}
function updateBalance(dt) {
  const speed = state.rideSpeed;
  const board = BOARD_TYPES[state.board.type];
  const lean = Math.abs(state.boardLean);
  const turn = smoothstep(7, 11, Math.abs(state.yawRate) * speed / SENSITIVITY[state.sensitivity].turn) * smoothstep(7, 12, speed)
    * (.55 + .45 * smoothstep(.2, .7, lean));
  const distance = state.z - waveCenter(state.rideWave, state.x);
  const high = (1 - smoothstep(.5, 3, distance)) * smoothstep(.1, .7, -Math.cos(state.heading));
  const slow = 1 - smoothstep(1, 4, speed);
  const weight = Math.abs(state.weightShift) * smoothstep(.25, .65, Math.abs(state.boardRoll))
    * smoothstep(5, 10, speed);
  const contact = state.airborne <= 0;
  const controlTolerance = 1 - .07 * clamp((SENSITIVITY[state.sensitivity].turn / 2.1 - 1) / .45, 0, 1);
  const turnStress = turn * .34 * controlTolerance * (1 - .3 * state.tuck) / board.stability;
  const highStress = high * .07;
  const slowStress = slow * .07;
  const weightStress = weight * .05;
  const stress = (turnStress + highStress + slowStress + weightStress) * (contact ? 1 : .3);
  const recovery = contact ? (.16 + state.tuck * .09) * (board.recovery || 1)
    * (1 - .25 * smoothstep(8, 12.5, speed) * smoothstep(.3, .75, lean)) : 0;
  state.balanceRecovering = stress < recovery;
  if (stress > recovery) {
    const largest = Math.max(turnStress, highStress, slowStress, weightStress);
    state.balanceCause = largest === turnStress ? "SHARP TURN" : largest === highStress ? "HIGH ON THE FACE"
      : largest === slowStress ? "LOW SPEED" : "WEIGHT SHIFT";
  }
  state.imbalance = clamp(state.imbalance + (stress - recovery) * dt, 0, 1);
  state.balancePhase = state.imbalance < .12 ? "STABLE" : "UNSTABLE";
  state.balanceLimitTime = state.imbalance >= .9 && !state.balanceRecovering
    ? state.balanceLimitTime + dt : Math.max(0, state.balanceLimitTime - dt * 2);
}
function updatePump(dt, faceSpeed, slope, facePosition, pocket, waveHeight) {
  if (dt <= 0) return 0;
  const pump = state.pump;
  const climbing = faceSpeed < -.35;
  const descending = faceSpeed > .35;
  const energy = smoothstep(.08, .55, -slope)
    * smoothstep(.07, .22, facePosition) * (1 - smoothstep(.5, .85, facePosition))
    * (.35 + .65 * pocket) * clamp(waveHeight / WAVE_HEIGHT, 0, 1)
    * smoothstep(.15, .55, Math.sin(state.travelHeading === null ? state.heading : state.travelHeading) * waveDirection(state.rideWave))
    * (1 - .7 * smoothstep(1.1, 2.7, Math.abs(state.yawRate)));
  if (climbing) {
    if (pump.phase !== "climb") {
      pump.phase = "climb";
      pump.distance = 0;
      pump.quality = 0;
      pump.time = 0;
      pump.efficiency = 0;
    }
    const distance = Math.min(-faceSpeed * dt, Math.max(0, 3 - pump.distance));
    pump.distance += distance;
    pump.quality += energy * distance;
  } else if (descending && pump.phase === "climb") {
    const quality = pump.distance > 0 ? pump.quality / pump.distance : 0;
    if (pump.distance >= .3 && pump.time >= .12 && pump.time <= 2.5 && pump.compression >= .12 && quality >= .12) {
      pump.phase = "release";
      pump.efficiency = quality;
    } else {
      if (pump.distance >= .12) pump.penalty = Math.min(.15, pump.penalty + .1);
      pump.phase = "idle";
    }
  }
  if (pump.phase === "climb") {
    pump.time += dt;
    if (pump.time > 2.5) pump.phase = "idle";
  }
  const targetCompression = climbing && pump.phase === "climb"
    ? .7 * smoothstep(.35, 2.3, -faceSpeed) * (1 - smoothstep(4.5, 8, -faceSpeed)) * (1 - .8 * state.tuck) : 0;
  const previousCompression = pump.compression;
  pump.compression += (targetCompression - pump.compression) * (1 - Math.exp(-dt * 5));
  const extension = Math.max(0, previousCompression - pump.compression);
  const board = BOARD_TYPES[state.board.type];
  const gain = descending && pump.phase === "release"
    ? extension * 3.2 * Math.min(pump.efficiency, energy) * smoothstep(2, 5, state.rideSpeed)
      * (1 - smoothstep(board.speed - 3, board.speed, state.rideSpeed)) * (1 - .8 * state.tuck) * board.pump : 0;
  if (pump.phase === "release" && pump.compression < .015) pump.phase = "idle";
  const penalty = Math.min(pump.penalty, .35 * dt);
  pump.penalty -= penalty;
  return (gain - penalty) / dt;
}
function update(dt) {
  if (!state.started || state.paused) return;
  if (heat.active) {
    heat.remaining = Math.max(0, heat.remaining - dt);
    if (heat.remaining === 0) finishHeat();
    else $("heatText").textContent = `SOLO HEAT · ${Math.ceil(heat.remaining)}s · BEST TWO ${heatTotal()}`;
  }
  const wasRiding = state.riding;
  const previousX = state.x, previousZ = state.z;
  const previousY = wasRiding ? (state.airborne > 0 ? state.airHeight : waterHeight(state.x, state.z)) : 0;
  const approaching = !state.riding && state.wipeoutTime <= 0 ? nearestWave(state.x, state.z) : null;
  const faceDistance = state.riding ? state.z - waveCenter(state.rideWave, state.x) : 0;
  state.time += dt;
  state.trickCooldown = Math.max(0, state.trickCooldown - dt);
  state.trickMotion = Math.max(0, state.trickMotion - dt * 1.8);
  state.snapSpray = Math.max(0, state.snapSpray - dt);
  while (wakeTrail.length && state.time - wakeTrail[0].time > 4.2) wakeTrail.shift();
  while (boardSplashes.length && state.time - boardSplashes[0].time > 1) boardSplashes.shift();
  if (keys.has("ArrowLeft")) state.look -= dt * 1.5;
  if (keys.has("ArrowRight")) state.look += dt * 1.5;
  state.look = clamp(state.look, -Math.PI, Math.PI);
  if (keys.has("ArrowUp")) state.lookPitch -= dt;
  if (keys.has("ArrowDown")) state.lookPitch += dt;
  state.lookPitch = clamp(state.lookPitch, -.6, 1.05);
  const steering = (keys.has("KeyA") ? 1 : 0) - (keys.has("KeyD") ? 1 : 0);
  const isDucking = keys.has("ShiftLeft") || keys.has("ShiftRight");
  state.duck += ((isDucking && !state.riding && state.wipeoutTime <= 0 && state.washRemaining < .1 ? 1 : 0) - state.duck) * (1 - Math.exp(-dt * 5));
  state.duckDepth += ((state.riding ? 0 : state.duck * 2.8) - state.duckDepth) * (1 - Math.exp(-dt * 3.5));
  const divePitch = state.riding ? 0 : clamp((state.duck * 2.8 - state.duckDepth) * .28, -.25, .48);
  state.duckPitch += (divePitch - state.duckPitch) * (1 - Math.exp(-dt * 6));
  state.tuck += ((isDucking && state.riding && state.airborne <= 0 ? 1 : 0) - state.tuck) * Math.min(1, dt * 7);

  if (state.riding) {
    state.rideTime += dt;
    const throttle = keys.has("KeyS") ? -1 : keys.has("KeyW") ? 1 : 0;
    const sensitivity = SENSITIVITY[state.sensitivity];
    const board = BOARD_TYPES[state.board.type];
    if (state.travelHeading === null) state.travelHeading = state.heading;
    const turnRate = state.airborne > 0 ? 2 * board.aerial * (1 + (sensitivity.turn - 1) * .45)
      : 1.35 * sensitivity.turn * board.turn * clamp(8 / Math.max(state.rideSpeed, .1), .65, 1.25)
        * smoothstep(0, 3, state.rideSpeed);
    const angularResponse = steering ? sensitivity.response : BOARD_HANDLING.angularDamping;
    const velocityChange = (steering * turnRate - state.turnVelocity) * (1 - Math.exp(-dt * angularResponse));
    state.turnVelocity += clamp(velocityChange, -BOARD_HANDLING.angularAcceleration * dt, BOARD_HANDLING.angularAcceleration * dt);
    state.weightShift += (throttle - state.weightShift) * (1 - Math.exp(-dt * 7));
    const oldHeading = state.heading;
    state.heading = angleDistance(state.heading + state.turnVelocity * dt, 0);
    const turn = angleDistance(state.heading, oldHeading);
    const actualTurn = Math.abs(turn);
    state.yawRate = dt > 0 ? turn / dt : 0;
    state.boardLean += ((turnRate > 0 ? clamp(state.yawRate / turnRate, -1, 1) : 0)
      * (state.tuck > .5 ? BOARD_HANDLING.tuckLean : BOARD_HANDLING.maxLean) * (board.lean || 1)
      - state.boardLean) * (1 - Math.exp(-dt * BOARD_HANDLING.railResponse));
    if (state.airborne > 0) {
      state.pump.phase = "idle";
      state.pump.penalty = 0;
      state.pump.compression *= Math.exp(-dt * 5);
      state.airborne += dt;
      state.boardPitch += (clamp(state.airVelocity * .035, -.35, .35) - state.boardPitch) * Math.min(1, dt * 3);
      state.boardRoll += (state.boardLean * .55 - state.boardRoll) * (1 - Math.exp(-dt * 7));
      state.x += state.airXVelocity * dt;
      state.z += state.airZVelocity * dt;
      state.airVelocity -= 9.8 * dt;
      state.airHeight += state.airVelocity * dt;
      const ground = waterHeight(state.x, state.z);
      if (!steering && state.airVelocity < 0 && state.airHeight - ground < 1.6
        && Math.abs(state.boardLean) < .6 && Math.abs(angleDistance(state.heading, state.airStartHeading)) < .65) {
        state.heading = angleDistance(state.heading - angleDistance(state.heading, state.airStartHeading) * (1 - Math.exp(-dt * 1.5)), 0);
      }
      if (state.airborne > .15 && state.airHeight <= ground) {
        const rotation = Math.abs(angleDistance(state.heading, state.airStartHeading));
        const landingDistance = state.z - waveCenter(state.rideWave, state.x);
        addBoardSplash((Math.abs(state.airVelocity) + state.rideSpeed * .3) / 9);
        const impact = smoothstep(2.5, 8, -state.airVelocity);
        const landingStrain = .06 + .24 * impact + .16 * smoothstep(.2, 1.1, rotation);
        const failed = rotation > 1.1 - state.imbalance * .2 || Math.abs(state.boardLean) > .78
          || state.airVelocity < -11.2 + state.imbalance * 1.5 || landingDistance < -.3 || landingDistance > FACE_WIDTH + .3;
        state.airborne = 0;
        if (failed) wipeout("HARD OR UNBALANCED LANDING");
        else {
          state.imbalance = Math.min(1, state.imbalance + landingStrain);
          state.balanceCause = "LANDING IMPACT";
          const relativeZ = state.airZVelocity - waveVelocity(state.rideWave, state.x, state.airXVelocity);
          const landingSpeed = Math.hypot(state.airXVelocity, relativeZ);
          state.travelHeading = landingSpeed > .1
            ? Math.atan2(state.airXVelocity, relativeZ) : state.heading;
          state.rideSpeed = Math.min(landingSpeed, board.speed);
          state.z = waveCenter(state.rideWave, state.x) + clamp(landingDistance, .1, FACE_WIDTH);
          state.landingDrag = clamp(1 + Math.abs(state.airVelocity) * .45, 1, 4);
          state.trickCooldown = 1.5;
          addScore(Math.round((250 + state.rideSpeed * 20 + rotation * 120) / 10) * 10, "AERIAL");
        }
      }
    } else {
      const grip = BOARD_HANDLING.gripLow + (BOARD_HANDLING.gripHigh - BOARD_HANDLING.gripLow)
        * smoothstep(3, board.speed, state.rideSpeed);
      state.travelHeading = angleDistance(state.travelHeading
        + angleDistance(state.heading, state.travelHeading) * (1 - Math.exp(-dt * grip * board.turn)), 0);
      const slip = angleDistance(state.heading, state.travelHeading);
      const nextX = state.x + Math.sin(state.travelHeading) * state.rideSpeed * dt;
      const desiredDistance = faceDistance + Math.cos(state.travelHeading) * state.rideSpeed * dt;
      state.faceExitDistance = desiredDistance > FACE_WIDTH
        ? state.faceExitDistance + desiredDistance - FACE_WIDTH : 0;
      const d = clamp(desiredDistance, .1, FACE_WIDTH);
      const faceSpeed = dt > 0 ? (d - faceDistance) / dt : 0;
      state.faceMotion += (clamp(faceSpeed / 3.5, -1, 1) - state.faceMotion) * Math.min(1, dt * 5);
      const currentSection = waveSection(state.rideWave, state.x);
      const slope = (waveFaceHeight(d + .1, currentSection) - waveFaceHeight(d - .1, currentSection)) / .2;
      const pitch = clamp(Math.atan(slope * Math.cos(state.heading)), -.6, .6);
      const roll = clamp(Math.atan(-slope * Math.sin(state.heading)) + state.boardLean * .4, -.7, .7);
      state.boardPitch += (pitch - state.boardPitch) * Math.min(1, dt * 5);
      state.boardRoll += (roll - state.boardRoll) * (1 - Math.exp(-dt * 15));
      const gravity = dt > 0 ? clamp((waveFaceHeight(faceDistance, currentSection)
        - waveFaceHeight(d, currentSection)) / dt * .45, -1.2, 2) : 0;
      const facePosition = d / FACE_WIDTH;
      const powerZone = smoothstep(.1, .32, facePosition) * (1 - smoothstep(.8, 1, facePosition));
      const pocket = smoothstep(1, 8, currentSection.gap) * (1 - smoothstep(40, 70, currentSection.gap));
      const line = smoothstep(.25, .55, Math.sin(state.travelHeading) * waveDirection(state.rideWave));
      const waveDrive = .7 * powerZone * pocket * line;
      const pumpDrive = updatePump(dt, faceSpeed, slope, facePosition, pocket, currentSection.height);
      if (pumpDrive > .01) completePractice("pump");
      const throttleDrive = 1.15 * (.65 + .2 * powerZone + .15 * pocket)
        * (1 - .35 * smoothstep(7, 12.5, state.rideSpeed))
        * (1 - .2 * smoothstep(.1, 1, slope * Math.cos(state.heading)));
      const drag = .18 + .0042 * state.rideSpeed * state.rideSpeed
        + BOARD_HANDLING.lateralDrag * Math.sin(slip) ** 2 * state.rideSpeed;
      const takeoffDrive = clamp((RIDE_SPEED - state.rideSpeed) * 2.5, 0, 5)
        * (1 - smoothstep(.5, 3, state.rideTime)) * (throttle < 0 ? 0 : 1);
      const acceleration = gravity + waveDrive + pumpDrive - drag - .55 * (dt > 0 ? actualTurn / dt : 0)
        + takeoffDrive - state.landingDrag + Math.max(0, throttle) * throttleDrive * board.acceleration + Math.min(0, throttle) * 2;
      state.rideSpeed = clamp(state.rideSpeed + acceleration * dt, 0, board.speed);
      state.landingDrag = Math.max(0, state.landingDrag - dt * 4);
      if (faceSpeed > 0 && d > FACE_WIDTH * .45) {
        if (state.bottomAwarded) {
          state.bottomAwarded = false;
          state.bottomTurn = 0;
        }
        state.bottomCharge = Math.min(1, state.bottomCharge + faceSpeed * dt * .28);
      } else {
        state.bottomCharge = Math.max(0, state.bottomCharge - dt * .09);
      }
      state.x = nextX;
      state.z = waveCenter(state.rideWave, state.x) + d;
      const section = waveSection(state.rideWave, state.x);
      if (state.bottomCharge > .16 && state.faceMotion < -.35 && faceSpeed < -.35 && faceDistance > .1 && d <= 1.7
        && state.rideSpeed > 6.6 && section.foam < .12) {
        addBoardSplash(state.rideSpeed / 10);
        state.airborne = .001;
        state.airHeight = waterHeight(state.x, state.z) + .05;
        state.airVelocity = (4.7 + Math.min(1.5, (state.rideSpeed - 6.6) * .3)
          + .35 * smoothstep(6.6, 11, state.rideSpeed) * smoothstep(3, 7, -faceSpeed)) * board.aerial;
        state.airXVelocity = Math.sin(state.travelHeading) * state.rideSpeed;
        // The lip redirects the climb upward and slightly back toward the face.
        state.airZVelocity = waveVelocity(state.rideWave, state.x, state.airXVelocity) + Math.max(0, -faceSpeed) * .1;
        state.airStartHeading = state.heading;
        completePractice("air");
        audioEvent(.35);
        state.bottomCharge = 0;
        state.trickMotion = 1;
        notice("<b>Air!</b>\nCONTROL YOUR LANDING", 1.4);
      } else {
        if (d > FACE_WIDTH * .58 && state.bottomCharge > .15 && !state.bottomAwarded)
          state.bottomTurn += actualTurn;
        else state.bottomTurn = Math.max(0, state.bottomTurn - dt * .2);
        if (state.bottomTurn > .3 && faceSpeed < -.1 && state.rideSpeed > 4
          && !state.bottomAwarded && state.trickCooldown <= 0) {
          state.bottomTurn = 0;
          state.bottomAwarded = true;
          state.trickCooldown = 1.4;
          addScore(Math.round((70 + state.rideSpeed * 10) / 10) * 10, "BOTTOM TURN");
        }
        if (d < FACE_WIDTH * .3 && faceSpeed < -.3) state.crestApproach = 1.6;
        else state.crestApproach = Math.max(0, state.crestApproach - dt);
        if (d < FACE_WIDTH * .3 && state.crestApproach > 0) state.crestTurn += actualTurn;
        else state.crestTurn = Math.max(0, state.crestTurn - dt * .3);
        if (state.crestTurn > .3 && state.crestApproach > 0 && faceSpeed > .1
          && d < FACE_WIDTH * .3 && state.rideSpeed > 6 && state.trickCooldown <= 0) {
          state.crestTurn = 0;
          state.crestApproach = 0;
          state.trickCooldown = 1.5;
          state.snapSpray = .8;
          state.snapOrigin = { x: state.x, z: state.z, y: waterHeight(state.x, state.z),
            heading: state.heading, speed: state.rideSpeed, turn: Math.abs(state.yawRate),
            direction: Math.sign(state.yawRate) };
          lensEffect.emit(Math.min(1.5, state.rideSpeed * Math.abs(state.yawRate) / 10));
          state.trickMotion = 1;
          addScore(Math.round((100 + state.rideSpeed * 18 + Math.abs(state.turnVelocity) * 80) / 10) * 10, "SNAP");
        }
        const alongWave = Math.sin(state.travelHeading) * waveDirection(state.rideWave);
        if (section.gap > 17 && alongWave > .35 && state.rideSpeed > 4) state.shoulderReady = true;
        if (state.shoulderReady && alongWave < -.2 && state.cutbackStart === null)
          state.cutbackStart = { x: state.x, gap: section.gap };
        if (state.cutbackStart !== null && alongWave > .2) state.cutbackStart = null;
        if (state.cutbackStart !== null && alongWave < -.2
          && (state.cutbackStart.x - state.x) * waveDirection(state.rideWave) > 2.5
          && section.gap < Math.min(32, state.cutbackStart.gap - 2.5) && state.trickCooldown <= 0) {
          state.cutbackStart = null;
          state.shoulderReady = false;
          state.trickCooldown = 1.5;
          addScore(Math.round((120 + state.rideSpeed * 16) / 10) * 10, "CUTBACK");
        }
      }
    }
    if (state.riding && state.faceExitDistance >= 6) wipeout("LOST CONTACT WITH THE WAVE");
    if (state.riding) {
      const crouch = clamp(state.tuck * .8 + Math.abs(state.boardLean) * .22
        + state.pump.compression * .42 + (state.airborne > 0 ? .3 : 0) + .15 * smoothstep(0, 4, state.landingDrag), 0, 1);
      state.bodyCrouch += (crouch - state.bodyCrouch) * (1 - Math.exp(-dt * BOARD_HANDLING.postureRecovery * (board.recovery || 1)));
      updateBalance(dt);
      if (state.balanceLimitTime >= .7) wipeout(`LOST BALANCE: ${state.balanceCause}`);
    }
    const rideSection = waveSection(state.rideWave, state.x);
    const closingLip = state.airborne <= 0 && rideSection.closing > 0
      ? waveLipHeight(state.rideWave, state.x, state.z, rideSection) : null;
    if (state.riding && (rideSection.foam >= .12 || (closingLip !== null
      && closingLip < waterHeight(state.x, state.z) + riderEyeHeight() * .7))) {
      wipeout();
    } else if (insideBarrel() && state.rideTime > 0.5) {
      completePractice("barrel");
      if (state.time - lastLensBarrel > 1.5) {
        lensEffect.emit(.5);
        lastLensBarrel = state.time;
      }
      state.barrelTime += dt;
      if (state.barrelTime - state.barrelAward >= 1) {
        state.barrelAward++;
        state.score += 100;
        if (!practice.active && !replay.active) progress.awardPoints(100, `${scoreSessionId}:${++scoreEvent}`);
        progress.barrel(state.barrelAward, state.score);
        state.lastTrick = `BARREL ${state.barrelAward}s  +100`;
      }
    } else {
      state.barrelTime = 0;
      state.barrelAward = 0;
    }
  } else if (state.wipeoutTime > 0) {
    state.wipeoutTime = Math.max(0, state.wipeoutTime - dt);
    state.z += 1.8 * dt;
    if (state.wipeoutTime === 0) notice("<b>Back to the lineup.</b>\nHOLD W TO PADDLE OUT", 2.5);
  } else {
    state.heading += steering * dt * 1.6;
    const targetSpeed = keys.has("KeyW") && !isDucking && state.duckDepth < .3 && state.washRemaining < .1 ? 3.4 : 0;
    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 1.8);
    state.speed *= Math.exp(-state.duckDepth * dt * .7);
    state.washDrag = Math.max(0, state.washDrag - dt);
    state.x += Math.sin(state.heading) * state.speed * dt;
    state.z += Math.cos(state.heading) * state.speed * dt;
    if (state.washRemaining > .001) {
      const displacement = state.washRemaining * (1 - Math.exp(-dt * 1.6));
      state.z -= displacement;
      state.washRemaining -= displacement;
    } else state.washRemaining = 0;
    if (state.returningToLineup && state.z <= state.returnZ) {
      state.returningToLineup = false;
      notice("<b>Back outside.</b>\nTURN TOWARD SHORE FOR THE NEXT WAVE", 3);
    }
    if (approaching && approaching.distance > -1
      && state.z - waveCenter(approaching.index, state.x) <= -1 && !passedWaves.has(approaching.index)) {
      state.lastWave = approaching.index;
      passedWaves.add(approaching.index);
      if (passedWaves.size > 8) passedWaves.delete(passedWaves.values().next().value);
      if (state.duckDepth >= 1.65) {
        completePractice("dive");
        audioEvent(.3);
        notice("<b>DUCK DIVE PERFEITO</b>", 1.8);
      } else {
        audioEvent(.8);
        state.washRemaining = 10 * (1 - smoothstep(.35, 1.65, state.duckDepth));
        state.washDrag = 2;
        state.speed *= .15;
        notice("<b>APANHADO PELA ONDA</b>", 2);
      }
    }
  }
  if (state.riding && state.airborne <= 0) {
    const last = wakeTrail[wakeTrail.length - 1];
    if (!last || state.time - last.time >= .07) {
      wakeTrail.push({ x: state.x, distance: state.z - waveCenter(state.rideWave, state.x),
        wave: state.rideWave, heading: state.heading, speed: state.rideSpeed,
        turn: Math.abs(state.yawRate), time: state.time });
      if (wakeTrail.length > 64) wakeTrail.shift();
    }
  }
  const lookingDownLine = state.riding && insideBarrel() ? state.tuck : 0;
  state.barrelView += (lookingDownLine - state.barrelView) * Math.min(1, dt * 5);
  if (state.riding && wasRiding && dt > 0) {
    const y = state.airborne > 0 ? state.airHeight : waterHeight(state.x, state.z);
    state.boardWorldSpeed = Math.hypot(state.x - previousX, y - previousY, state.z - previousZ) / dt;
  } else state.boardWorldSpeed = 0;
}
function project(x, y, z, camera) {
  const dx = x - (camera.x === undefined ? state.x : camera.x);
  const dz = z - (camera.z === undefined ? state.z : camera.z);
  const sin = Math.sin(camera.angle), cos = Math.cos(camera.angle);
  const side = dx * cos - dz * sin;
  const depth = dx * sin + dz * cos;
  if (depth < 0.8) return null;
  return {
    x: state.width / 2 + side / depth * camera.focal,
    y: camera.horizon + (camera.y - y) / depth * camera.focal,
    depth
  };
}
function projectFace(vertices, camera) {
  const sin = Math.sin(camera.angle), cos = Math.cos(camera.angle);
  const near = .05;
  const view = vertices.map(point => {
    const dx = point.x - (camera.x === undefined ? state.x : camera.x);
    const dz = point.z - (camera.z === undefined ? state.z : camera.z);
    return { side: dx * cos - dz * sin, depth: dx * sin + dz * cos, y: point.y };
  });
  const clipped = [];
  for (let i = 0; i < view.length; i++) {
    const a = view[i], b = view[(i + 1) % view.length];
    const aInside = a.depth >= near, bInside = b.depth >= near;
    if (aInside) clipped.push(a);
    if (aInside !== bInside) {
      const t = (near - a.depth) / (b.depth - a.depth);
      clipped.push({ side: a.side + (b.side - a.side) * t, depth: near, y: a.y + (b.y - a.y) * t });
    }
  }
  if (clipped.length < 3) return null;
  return {
    depth: clipped.reduce((sum, p) => sum + p.depth, 0) / clipped.length,
    points: clipped.map(p => ({
      x: state.width / 2 + p.side / p.depth * camera.focal,
      y: camera.horizon + (camera.y - p.y) / p.depth * camera.focal
    }))
  };
}
function drawSky(camera) {
  const w = state.width, h = state.height;
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, "#72a8b8");
  sky.addColorStop(0.5, "#a9c7c3");
  sky.addColorStop(1, "#e6d6b3");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const sunX = w * (0.76 - angleDistance(camera.angle, 0) * .23), sunY = h * 0.16;
  const glow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, h * 0.35);
  glow.addColorStop(0, "rgba(255,247,218,.8)");
  glow.addColorStop(.25, "rgba(255,232,189,.25)");
  glow.addColorStop(1, "rgba(255,244,206,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h * 0.6);
  ctx.fillStyle = "#fff3ce";
  ctx.beginPath(); ctx.arc(sunX, sunY, Math.max(3, h * 0.018), 0, TAU); ctx.fill();
  for (let i = 0; i < 10; i++) {
    const x = ((i * .23 + .08 - camera.angle * .12) % 1.4 + 1.4) % 1.4 * w - w * .2;
    const y = h * (.09 + (i % 4) * .055);
    const cloud = ctx.createRadialGradient(x, y, 0, x, y, w * .1);
    cloud.addColorStop(0, "rgba(255,250,231,.19)");
    cloud.addColorStop(1, "rgba(255,250,231,0)");
    ctx.fillStyle = cloud;
    ctx.save(); ctx.translate(x, y); ctx.scale(1, .2); ctx.translate(-x, -y);
    ctx.fillRect(x - w * .1, y - w * .1, w * .2, w * .2);
    ctx.restore();
  }
  if (Math.cos(camera.angle) > 0) {
    const coast = ctx.createLinearGradient(0, h * .34, 0, h * .44);
    coast.addColorStop(0, "#839b92"); coast.addColorStop(1, "#647d72");
    ctx.fillStyle = coast;
    ctx.beginPath(); ctx.moveTo(0, h * .44);
    for (let x = 0; x <= w; x += 4) {
      const worldX = x / w + camera.angle * .3;
      const land = Math.max(0, 1 - Math.abs(worldX - .12) * 2.5);
      const peaks = .025 + .018 * Math.sin(worldX * 18) + .008 * Math.sin(worldX * 51);
      ctx.lineTo(x, h * (.44 - land * peaks));
    }
    ctx.lineTo(w, h * .44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(225,213,181,.55)";
    ctx.fillRect(0, h * .437, w, h * .005);
  }
  const ocean = ctx.createLinearGradient(0, h * .44, 0, h);
  ocean.addColorStop(0, "#7caeaa"); ocean.addColorStop(.3, "#327f87"); ocean.addColorStop(1, "#0b4d60");
  ctx.fillStyle = ocean;
  ctx.fillRect(0, h * .44, w, h * .56);
}
function drawWater(camera) {
  const angle = camera.angle;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const cameraX = camera.x === undefined ? state.x : camera.x;
  const cameraZ = camera.z === undefined ? state.z : camera.z;
  const rows = ctx === previewContext ? 20 : 34, cols = ctx === previewContext ? 18 : 30;
  const stepX = ctx === previewContext ? 7 : 4.2;
  const grid = [];
  for (let r = 0; r <= rows; r++) {
    const depth = 1.3 + Math.pow(r / rows, 1.7) * 105;
    const row = [];
    for (let c = 0; c <= cols; c++) {
      const side = (c - cols / 2) * stepX * (0.25 + depth / 40);
      const x = cameraX + sin * depth + cos * side;
      const z = cameraZ + cos * depth - sin * side;
      const height = waterHeight(x, z);
      row.push({ p: project(x, height, z, camera), height, x, z });
    }
    grid.push(row);
  }
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c], e = grid[r + 1][c + 1];
      if (!a.p || !b.p || !d.p || !e.p) continue;
      const height = (a.height + b.height + d.height + e.height) / 4;
      const slope = (d.height + e.height - a.height - b.height) * 0.5;
      const distance = a.p.depth;
      const light = clamp(0.3 + height * 0.055 + slope * 0.09 + distance * 0.002, .16, .82);
      const shimmer = Math.sin(a.x * .6 + a.z * .27 + state.time * 1.7) * 3;
      const sideSlope = (b.height - a.height) / Math.max(.1, Math.hypot(b.x - a.x, b.z - a.z));
      const forwardSlope = (d.height - a.height) / Math.max(.1, Math.hypot(d.x - a.x, d.z - a.z));
      const normalLength = Math.hypot(sideSlope, forwardSlope, 1);
      const nx = (-cos * sideSlope - sin * forwardSlope) / normalLength;
      const ny = 1 / normalLength;
      const nz = (sin * sideSlope - cos * forwardSlope) / normalLength;
      const vx = cameraX - a.x, vy = camera.y - height, vz = cameraZ - a.z;
      const viewLength = Math.hypot(vx, vy, vz) || 1;
      const viewX = vx / viewLength, viewY = vy / viewLength, viewZ = vz / viewLength;
      const fresnel = Math.pow(1 - clamp(nx * viewX + ny * viewY + nz * viewZ, 0, 1), 3);
      const hx = viewX + .36, hy = viewY + .83, hz = viewZ - .42;
      const halfLength = Math.hypot(hx, hy, hz) || 1;
      const glint = Math.pow(clamp((nx * hx + ny * hy + nz * hz) / halfLength, 0, 1), 28) * 42;
      const reflection = fresnel * 9 + glint * (.7 + .3 * Math.sin(a.x * .27 + a.z * .19 - state.time * 1.3));
      const red = Math.round(9 + light * 80 + shimmer + reflection);
      const green = Math.round(65 + light * 110 + shimmer + reflection);
      const blue = Math.round(80 + light * 105 + shimmer + reflection * .85);
      ctx.fillStyle = `rgb(${red},${green},${blue})`;
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(e.p.x, e.p.y); ctx.lineTo(d.p.x, d.p.y);
      ctx.closePath(); ctx.fill();
      if (height > 3.4 && Math.abs(slope) < 1.6) {
        ctx.strokeStyle = `rgba(227,249,239,${clamp((height - 3.4) * .32, 0, .6)})`;
        ctx.lineWidth = clamp(45 / distance, 1, 4);
        ctx.beginPath(); ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.stroke();
      } else if (distance < 80 && Math.sin(a.x * 3.7 + a.z * 2.2 + state.time * 1.2) > .94) {
        ctx.strokeStyle = `rgba(215,244,226,${clamp(.17 - distance / 700, .025, .17)})`;
        ctx.lineWidth = clamp(15 / distance, .4, 1.3);
        ctx.beginPath(); ctx.moveTo(a.p.x, a.p.y); ctx.lineTo((a.p.x + b.p.x) / 2, (a.p.y + b.p.y) / 2); ctx.stroke();
      }
    }
  }
}
function drawTubes(camera) {
  const approximate = Math.round((state.z - state.time * WAVE_SPEED - WAVE_ORIGIN) / WAVE_SPACING);
  const faces = [];
  const lips = [];
  const curveSegments = ctx === previewContext ? 18 : 24;
  const showOuterLip = !insideBarrel();
  const outerLip = (point, t, section) => {
    const thickness = section.curl * Math.sin(t * Math.PI / 2)
      * (1.05 + .15 * Math.sin(point.x * .12 - state.time));
    return { x: point.x, y: point.y + thickness, z: point.z - thickness * .3 };
  };
  const start = Math.floor((state.x - 75) / 3) * 3;
  const coordinates = [];
  for (let x = start; x <= state.x + 75; x += Math.abs(x - state.x) < 10
    ? (ctx === previewContext ? 1.5 : .9) : (ctx === previewContext ? 4 : 3.5)) {
    coordinates.push(x);
  }
  const alongSegments = coordinates.length - 1;
  for (let index = approximate - 1; index <= approximate + 1; index++) {
    if (Math.abs(state.z - waveCenter(index, state.x)) > 110) continue;
    const grid = [], sections = [];
    for (let i = 0; i <= alongSegments; i++) {
      const x = coordinates[i];
      const row = [];
      const section = waveSection(index, x);
      sections.push(section);
      const center = waveCenter(index, x);
      const roll = Math.sin(x * .16 - state.time * 1.3 + index);
      for (let j = 0; j <= curveSegments; j++) {
        row.push(tubePoint(index, x, j / curveSegments, section, center, roll));
      }
      grid.push(row);
    }
    for (let i = 0; i < alongSegments; i++) {
      const x = (coordinates[i] + coordinates[i + 1]) / 2;
      const section = waveSection(index, x);
      for (let j = 0; j < curveSegments; j++) {
        const a = grid[i][j], b = grid[i + 1][j], c = grid[i][j + 1];
        const face = projectFace([a, b, grid[i + 1][j + 1], c], camera);
        if (!face || face.depth > 120 || face.points.every(p => p.x < 0)
          || face.points.every(p => p.x > state.width)
          || face.points.every(p => p.y < 0) || face.points.every(p => p.y > state.height)) continue;
        const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
        const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const normalLength = Math.hypot(nx, ny, nz) || 1;
        const dx = (camera.x === undefined ? state.x : camera.x) - a.x;
        const dy = camera.y - a.y;
        const dz = (camera.z === undefined ? state.z : camera.z) - a.z;
        const viewLength = Math.hypot(dx, dy, dz) || 1;
        const facing = Math.abs((nx * dx + ny * dy + nz * dz) / (normalLength * viewLength));
        const fresnel = Math.pow(1 - clamp(facing, 0, 1), 3);
        const shimmer = Math.sin(x * .12 + j * .15 - state.time * .7) * .015;
        const crestLight = smoothstep(.46, .69, j / curveSegments) * (1 - smoothstep(.82, 1, j / curveSegments));
        const sun = Math.pow(Math.abs((nx * .36 + ny * .83 - nz * .42) / normalLength), 12)
          * (.035 + .025 * Math.sin(x * .16 - state.time));
        const lightStart = clamp(.21 + .20 * Math.abs(ny) / normalLength + .26 * crestLight + .12 * fresnel + shimmer + sun, .14, .78);
        const lightEnd = clamp(lightStart + .035 * Math.sin(j * .65 + state.time), .14, .8);
        const froth = section.foam * (.72 + .18 * Math.sin(x * 1.8 + j * 2.2 - state.time * 2));
        faces.push({ ...face, lightStart, lightEnd, froth, curve: j / curveSegments, detail: (i * 3 + j) % 13 === 0 });
        if (showOuterLip && j / curveSegments > .55 && section.curl > .05
          && camera.y > Math.min(a.y, b.y, c.y, grid[i + 1][j + 1].y) - 1.2) {
          const t = (j / curveSegments - .55) / .45;
          const nextT = ((j + 1) / curveSegments - .55) / .45;
          const outer = projectFace([outerLip(a, t, sections[i]), outerLip(b, t, sections[i + 1]),
            outerLip(grid[i + 1][j + 1], nextT, sections[i + 1]), outerLip(c, nextT, sections[i])], camera);
          if (outer && outer.depth < 120) {
            faces.push({ ...outer, lightStart: lightStart + .06, lightEnd: lightEnd + .06,
              froth: froth * .7, curve: j / curveSegments, detail: false });
          }
        }
      }
      const a = grid[i][curveSegments], b = grid[i + 1][curveSegments];
      if (section.curl > .05) {
        const outerA = outerLip(a, 1, sections[i]);
        const outerB = outerLip(b, 1, sections[i + 1]);
        const rim = projectFace([a, b, outerB, outerA], camera);
        if (rim && rim.depth < 120) {
          faces.push({ ...rim, lightStart: .64, lightEnd: .48, froth: .15 + section.foam * .65, curve: 1, detail: false });
        }
      }
      const from = project(a.x, a.y, a.z, camera), to = project(b.x, b.y, b.z, camera);
      if (from && to && from.depth > 1.5 && to.depth > 1.5 && from.depth < 120 && to.depth < 120) {
        lips.push({ from, to, depth: (from.depth + to.depth) / 2, strength: Math.max(section.curl, section.foam) });
      }
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const face of faces) {
    const color = light => {
      const mix = (base, foam) => Math.round(base * (1 - face.froth) + foam * face.froth);
      return `rgb(${mix(5 + light * 64, 225)},${mix(58 + light * 156, 238)},${mix(68 + light * 142, 229)})`;
    };
    const first = face.points[0], last = face.points[face.points.length - 1];
    const gradient = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    gradient.addColorStop(0, color(face.lightStart));
    gradient.addColorStop(1, color(face.lightEnd));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(face.points[0].x, face.points[0].y);
    for (let i = 1; i < face.points.length; i++) ctx.lineTo(face.points[i].x, face.points[i].y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = .55;
    ctx.stroke();
    if (face.detail && face.curve > .55 && face.froth < .2 && face.depth < 70) {
      ctx.strokeStyle = `rgba(183,239,225,${clamp(.10 - face.depth / 1000, .015, .10)})`;
      ctx.lineWidth = clamp(12 / face.depth, .45, 1.6);
      ctx.beginPath();
      ctx.moveTo(face.points[0].x, face.points[0].y);
      ctx.lineTo(face.points[1].x, face.points[1].y);
      ctx.stroke();
    }
  }
  for (const lip of lips) {
    ctx.strokeStyle = `rgba(215,242,229,${lip.strength * clamp(.65 - lip.depth / 180, .1, .65)})`;
    ctx.lineWidth = clamp(48 / lip.depth, 1, 6);
    ctx.beginPath();
    ctx.moveTo(lip.from.x, lip.from.y);
    ctx.lineTo(lip.to.x, lip.to.y);
    ctx.stroke();
  }
}
function drawSpray(camera) {
  const approximate = Math.round((state.z - state.time * WAVE_SPEED - WAVE_ORIGIN) / WAVE_SPACING);
  for (let index = approximate - 1; index <= approximate + 1; index++) {
    if (waveAge(index) <= 0) continue;
    const front = peelPosition(index);
    if (Math.abs(front - state.x) > 85) continue;
    const direction = waveDirection(index);
    const impact = waveSection(index, front + 4 * direction);
    for (let i = 0; i < 65; i++) {
      const age = (state.time * .5 + i * .173) % 1;
      const x = front - direction * ((i % 9) * .65 + age * 2.5);
      if (x * direction < PEAK_X) continue;
      const z = waveCenter(index, x) + impact.reach * .65 + Math.sin(i * 3.2) * 1.4;
      const y = .4 + age * (2 + impact.height * .6) + Math.abs(Math.sin(i * 4.7)) * 1.1;
      const point = project(x, y, z, camera);
      if (!point || point.depth < 2 || point.depth > 100) continue;
      const radius = clamp(13 / point.depth, .5, 6);
      ctx.fillStyle = `rgba(239,255,247,${(1 - age) * .45})`;
      ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, TAU); ctx.fill();
    }
  }
  if (state.snapSpray > 0 && state.snapOrigin) {
    const origin = state.snapOrigin;
    const age = .8 - state.snapSpray;
    const intensity = clamp(origin.speed / RIDE_SPEED * (.65 + .35 * Math.min(origin.turn / 1.35, 1.5)), .5, 1.5);
    for (let i = 0; i < 36; i++) {
      const spread = Math.sin(i * 83.7);
      const back = age * (1.3 + (i % 7) * .28) * intensity;
      const sideways = spread * age * 2.2;
      const x = origin.x - Math.sin(origin.heading) * back + Math.cos(origin.heading) * sideways;
      const z = origin.z - Math.cos(origin.heading) * back - Math.sin(origin.heading) * sideways;
      const y = origin.y + .2 + age * (1.4 + (i % 5) * .4) - age * age * 1.3;
      const point = project(x, y, z, camera);
      if (!point) continue;
      ctx.fillStyle = `rgba(235,255,248,${state.snapSpray * .65})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, clamp(10 / point.depth, .5, 5), 0, TAU);
      ctx.fill();
    }
  }
  if (state.riding && state.airborne <= 0) {
    const strength = clamp(Math.abs(state.yawRate) * state.rideSpeed / 12, 0, 1);
    if (strength > .12) {
      const sin = Math.sin(state.heading), cos = Math.cos(state.heading);
      const direction = Math.sign(state.yawRate);
      for (let i = 0; i < 18; i++) {
        const age = (state.time * 2 + i * .173) % 1;
        const back = .5 + age * (1.2 + strength * 1.8);
        const side = -direction * (.25 + age * strength * (1 + (i % 4) * .2));
        const x = state.x - sin * back + cos * side;
        const z = state.z - cos * back - sin * side;
        const y = waterHeight(x, z) + .1 + age * (1 - age) * strength * (1.5 + (i % 5) * .3);
        const p = project(x, y, z, camera);
        if (!p) continue;
        ctx.fillStyle = `rgba(224,248,238,${strength * (1 - age) * .5})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(10 / p.depth, .5, 4), 0, TAU); ctx.fill();
      }
    }
  }
  for (const splash of boardSplashes) {
    const age = state.time - splash.time;
    if (age < 0 || age > 1) continue;
    for (let i = 0; i < 24; i++) {
      const direction = TAU * i / 24;
      const spread = (.8 + (i % 5) * .22) * splash.intensity;
      const x = splash.x + Math.cos(direction) * age * spread;
      const z = splash.z + WAVE_SPEED * age * .65 + Math.sin(direction) * age * spread;
      const y = splash.y + age * (2.1 + (i % 6) * .3) * splash.intensity - 4.9 * age * age;
      if (y < waterHeight(x, z)) continue;
      const p = project(x, y, z, camera);
      if (!p) continue;
      ctx.fillStyle = `rgba(230,250,242,${(1 - age) * .6})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(10 / p.depth, .5, 4), 0, TAU); ctx.fill();
    }
  }
}
function drawWake(camera) {
  for (let i = 1; i < wakeTrail.length; i++) {
    const previous = wakeTrail[i - 1], current = wakeTrail[i];
    if (current.wave !== previous.wave || current.time - previous.time > .2) continue;
    const fade = clamp(1 - (state.time - current.time) / 2.8, 0, 1);
    const strength = clamp(current.speed / RIDE_SPEED, 0, 1.3);
    if (fade <= 0 || strength < .12) continue;
    for (const side of [-1, 1]) {
      const vertex = sample => {
        const x = sample.x + Math.cos(sample.heading) * side * .25;
        const z = waveCenter(sample.wave, x) + sample.distance - Math.sin(sample.heading) * side * .25;
        return project(x, waterHeight(x, z) + .08, z, camera);
      };
      const a = vertex(previous), b = vertex(current);
      if (!a || !b) continue;
      ctx.strokeStyle = `rgba(218,249,239,${fade * strength * .38})`;
      ctx.lineWidth = clamp(camera.focal / b.depth * (.035 + Math.min(current.turn, 1.5) * .025), .6, 5);
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
}
function drawSurfer(camera) {
  const sin = Math.sin(state.heading), cos = Math.cos(state.heading);
  const air = state.airborne > 0 ? Math.max(0, state.airHeight - waterHeight(state.x, state.z)) : 0;
  const base = waterHeight(state.x, state.z) + air + .12;
  const pitch = state.riding ? state.boardPitch : 0;
  const roll = state.riding ? state.boardRoll : 0;
  const worldPoint = (side, forward, height) => {
    const along = forward * Math.cos(pitch) - height * Math.sin(pitch);
    const pitchedHeight = forward * Math.sin(pitch) + height * Math.cos(pitch);
    const across = side * Math.cos(roll) - pitchedHeight * Math.sin(roll);
    const y = side * Math.sin(roll) + pitchedHeight * Math.cos(roll);
    return { x: state.x + cos * across + sin * along,
      y: base + y, z: state.z - sin * across + cos * along };
  };
  const point = (side, forward, height) => {
    const p = worldPoint(side, forward, height);
    return project(p.x, p.y, p.z, camera);
  };
  const center = point(0, 0, 0);
  if (!center) return;
  const scale = clamp(camera.focal / center.depth, 2, 220);
  const polygon = (vertices, color) => {
    const points = vertices.map(v => point(...v));
    if (points.some(p => !p)) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fill();
  };
  const limb = (from, to, width, color) => {
    const a = point(...from), b = point(...to);
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, width * scale);
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  };
  const board = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16, forward = -1.18 + u * 2.48;
    const width = .30 * Math.pow(Math.sin(Math.PI * u), .7) * (1.03 - .25 * u);
    board.push([width, forward, .03 + .11 * Math.pow(forward / 1.3, 2)]);
  }
  for (let i = 16; i >= 0; i--) {
    const u = i / 16, forward = -1.18 + u * 2.48;
    const width = .30 * Math.pow(Math.sin(Math.PI * u), .7) * (1.03 - .25 * u);
    board.push([-width, forward, .03 + .11 * Math.pow(forward / 1.3, 2)]);
  }
  if (state.airborne > 0) {
    for (const side of [-.17, .17]) {
      polygon([[side, -.92, 0], [side, -.78, -.27], [side, -.38, 0]], "#315d60");
    }
    polygon([[0, -1.04, 0], [0, -.87, -.29], [0, -.5, 0]], "#244f54");
  }
  const shadow = project(state.x, waterHeight(state.x, state.z) + .03, state.z, camera);
  if (shadow && state.riding) {
    ctx.save();
    ctx.translate(shadow.x, shadow.y);
    ctx.scale(scale * .36, Math.max(1, scale * .08));
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, `rgba(2,32,38,${.28 / (1 + air)})`);
    shade.addColorStop(1, "rgba(2,32,38,0)");
    ctx.fillStyle = shade;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill();
    ctx.restore();
  }
  polygon(board.map(v => [v[0], v[1], v[2] - .07]), "#789c97");
  const deckLight = ctx.createLinearGradient(center.x - scale * .3, center.y, center.x + scale * .3, center.y);
  deckLight.addColorStop(0, "#94b6ae");
  deckLight.addColorStop(.3, "#e8ead9");
  deckLight.addColorStop(.6, "#f5f1df");
  deckLight.addColorStop(1, "#a2c2b9");
  polygon(board, deckLight);
  limb([0, -1.04, .08], [0, 1.16, .12], .012, "rgba(151,123,91,.65)");
  limb([-.16, -.75, .075], [-.14, -.25, .075], .035, "rgba(110,145,136,.5)");
  limb([.18, -.35, .065], [.10, .85, .105], .015, "rgba(255,255,248,.65)");
  if (!state.riding) {
    const paddle = keys.has("KeyW") ? Math.sin(state.time * 7) * .32 : 0;
    limb([0, -.55, .25], [0, .48, .35], .30, "#203d45");
    limb([-.16, .15, .32], [-.48, .15 + paddle, .08], .10, "#ad8066");
    limb([.16, .15, .32], [.48, .15 - paddle, .08], .10, "#ad8066");
    limb([0, .55, .35], [0, .64, .35], .24, "#ba8a6e");
    return;
  }
  const mesh = [];
  const face = (vertices, color) => {
    const world = vertices.map(v => worldPoint(...v));
    const a = world[0], b = world[1], c = world[2];
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    const cx = camera.x === undefined ? state.x : camera.x;
    const cz = camera.z === undefined ? state.z : camera.z;
    if (nx * (cx - a.x) + ny * (camera.y - a.y) + nz * (cz - a.z) >= 0) return;
    const projected = projectFace(world, camera);
    if (!projected) return;
    const light = .55 + .45 * Math.abs((nx * .36 + ny * .83 - nz * .42) / length);
    const height = vertices.reduce((sum, v) => sum + v[2], 0) / vertices.length;
    const bounce = (1 - smoothstep(.1, 1.6, height)) * (1 - Math.min(air / 3, 1))
      * (.6 + .4 * Math.sin(state.time * 2 + state.x * .3));
    const reflected = [3, 12, 12];
    mesh.push({ ...projected, color: `rgb(${color.map((v, i) => Math.round(v * light + bounce * reflected[i])).join(",")})` });
  };
  const tube = (a, b, radiusA, radiusB, color) => {
    const axis = b.map((value, i) => value - a[i]);
    const length = Math.hypot(...axis);
    if (length < .001) return;
    const n = axis.map(v => v / length);
    const reference = Math.abs(n[2]) > .9 ? [0, 1, 0] : [0, 0, 1];
    const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let u = cross(n, reference);
    const ul = Math.hypot(...u);
    u = u.map(v => v / ul);
    const v = cross(n, u);
    const ring = (center, radius, angle) => center.map((value, i) =>
      value + radius * (u[i] * Math.cos(angle) + v[i] * Math.sin(angle)));
    for (let i = 0; i < 8; i++) {
      const t = TAU * i / 8, next = TAU * (i + 1) / 8;
      face([ring(a, radiusA, t), ring(a, radiusA, next), ring(b, radiusB, next), ring(b, radiusB, t)], color);
    }
  };
  const ellipsoid = (center, radius, color, start = -Math.PI / 2) => {
    const vertex = (latitude, longitude) => [
      center[0] + radius[0] * Math.cos(latitude) * Math.cos(longitude),
      center[1] + radius[1] * Math.cos(latitude) * Math.sin(longitude),
      center[2] + radius[2] * Math.sin(latitude)
    ];
    for (let j = 0; j < 4; j++) {
      const lat = start + (Math.PI / 2 - start) * j / 4;
      const nextLat = start + (Math.PI / 2 - start) * (j + 1) / 4;
      for (let i = 0; i < 8; i++) {
        const lon = TAU * i / 8, nextLon = TAU * (i + 1) / 8;
        face([vertex(lat, lon), vertex(lat, nextLon), vertex(nextLat, nextLon), vertex(nextLat, lon)], color);
      }
    }
  };
  const crouch = state.bodyCrouch;
  const hipHeight = .90 - crouch * .25, shoulderHeight = 1.43 - crouch * .43;
  const weight = state.weightShift * .09, turn = state.boardLean;
  const wobble = Math.sin(state.time * 7) * state.imbalance * .1;
  const hipForward = -.04 + weight, shoulderForward = .10 + weight * 1.5;
  const suit = [42, 84, 91], suitDark = [30, 65, 73], skin = [196, 144, 117];
  const hip = [0, hipForward, hipHeight], shoulders = [-turn * .08 + wobble, shoulderForward, shoulderHeight];
  tube(hip, shoulders, .16, .21, suit);
  ellipsoid(hip, [.17, .12, .13], suitDark);
  for (const side of [-1, 1]) {
    const footForward = side < 0 ? -.57 : .53;
    const ankle = [side * .13, footForward, .12];
    const hipJoint = [side * .095, hipForward, hipHeight];
    const df = ankle[1] - hipJoint[1], dh = ankle[2] - hipJoint[2];
    const distance = Math.max(.001, Math.hypot(df, dh));
    const bend = Math.sqrt(Math.max(0, .52 * .52 - distance * distance / 4));
    const knee = [side * .16, (hipForward + footForward) / 2 - dh / distance * bend,
      (hipHeight + ankle[2]) / 2 + df / distance * bend];
    tube(hipJoint, knee, .10, .075, suit);
    tube(knee, ankle, .075, .05, suitDark);
    ellipsoid(knee, [.075, .075, .075], suitDark);
    tube([side * .13, footForward - .10, .105], [side * .13, footForward + .10, .105], .052, .045, skin);
    const shoulder = [shoulders[0] + side * .17, shoulderForward + side * turn * .08, shoulderHeight - .04];
    const elbow = [side * (.39 + state.imbalance * .04) - turn * .08 + wobble, shoulderForward + side * .12, shoulderHeight - .25];
    const hand = [side * (.52 + state.imbalance * .08) - turn * .1 + wobble, shoulderForward + side * .23, shoulderHeight - .40 + crouch * .12];
    tube(shoulder, elbow, .065, .052, suit);
    tube(elbow, hand, .05, .035, skin);
    ellipsoid(hand, [.04, .045, .045], skin);
  }
  const neck = [shoulders[0], shoulderForward + .02, shoulderHeight + .12];
  tube(shoulders, neck, .07, .065, skin);
  const head = [neck[0], neck[1] + .02, neck[2] + .10];
  ellipsoid(head, [.105, .09, .125], skin);
  ellipsoid(head, [.108, .093, .128], [61, 48, 42], .35);
  mesh.sort((a, b) => b.depth - a.depth);
  for (const item of mesh) {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.moveTo(item.points[0].x, item.points[0].y);
    for (let i = 1; i < item.points.length; i++) ctx.lineTo(item.points[i].x, item.points[i].y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = item.color;
    ctx.lineWidth = .4;
    ctx.stroke();
  }
}
function drawBoard() {
  const w = state.width, h = state.height;
  const bob = Math.sin(state.time * (state.riding ? 5 : 2.5)) * (state.riding ? 3 : 6);
  const lean = state.boardLean * (state.riding ? 25 : 8) + state.trickMotion * 18;
  const air = state.airborne > 0 ? Math.min(h * .2, Math.max(0, state.airHeight - waterHeight(state.x, state.z)) * h * .05) : 0;
  const faceLevel = state.riding ? clamp(1 - (state.z - waveCenter(state.rideWave, state.x)) / FACE_WIDTH, 0, 1) : 0;
  const bw = Math.min(w * .18, h * .12) * (1 - faceLevel * .12 + state.tuck * .08);
  const nose = -h * (.36 + faceLevel * .045 + state.tuck * .035 - state.faceMotion * .015);
  ctx.save();
  ctx.translate(w * .5 + lean, h + bob - air - faceLevel * h * .015);
  ctx.rotate(-lean * .0025 + state.faceMotion * .025);
  if (state.riding && !state.airborne) {
    ctx.strokeStyle = `rgba(222,255,242,${.22 + faceLevel * .2})`;
    ctx.lineWidth = Math.max(2, h * .004);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * bw * 1.1, h * .02);
      ctx.bezierCurveTo(side * bw * 1.4, -h * .02, side * bw * 1.1, -h * .12, side * bw * .8, -h * .17);
      ctx.stroke();
    }
  }
  if (!state.riding) {
    const paddle = keys.has("KeyW") ? Math.sin(state.time * 7) * h * .035 : 0;
    for (const side of [-1, 1]) {
      const stroke = side * paddle;
      const skin = ctx.createLinearGradient(side * bw, 0, side * bw * 1.8, 0);
      skin.addColorStop(0, "#9a6554"); skin.addColorStop(.55, "#c49478"); skin.addColorStop(1, "#805646");
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.moveTo(side * bw * 1.1, h * .08);
      ctx.bezierCurveTo(side * bw * 1.15, -h * .01, side * bw * 1.35, -h * .08 + stroke, side * bw * 1.6, -h * .12 + stroke);
      ctx.bezierCurveTo(side * bw * 1.85, -h * .17 + stroke, side * bw * 1.85, -h * .12 + stroke, side * bw * 1.75, -h * .065 + stroke);
      ctx.bezierCurveTo(side * bw * 1.65, -h * .005, side * bw * 1.6, h * .06, side * bw * 1.55, h * .1);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.fillStyle = "rgba(3,37,44,.3)";
  ctx.beginPath(); ctx.ellipse(8, -h * .08, bw * 1.18, h * .27, 0, 0, TAU); ctx.fill();
  const deckPath = () => {
    ctx.moveTo(-bw * .91, h * .08);
    ctx.bezierCurveTo(-bw * 1.04, -h * .11, -bw * .72, -h * .33, 0, nose);
    ctx.bezierCurveTo(bw * .72, -h * .33, bw * 1.04, -h * .11, bw * .91, h * .08);
    ctx.closePath();
  };
  const rail = ctx.createLinearGradient(-bw, 0, bw, 0);
  rail.addColorStop(0, "#6a9794"); rail.addColorStop(.08, "#c6d6c9");
  rail.addColorStop(.5, "#ede8d3"); rail.addColorStop(.92, "#bccfc3"); rail.addColorStop(1, "#527f80");
  ctx.fillStyle = rail;
  ctx.beginPath();
  deckPath(); ctx.fill();
  ctx.strokeStyle = "rgba(36,87,83,.65)";
  ctx.lineWidth = Math.max(1, bw * .035);
  ctx.stroke();
  ctx.save();
  ctx.clip();
  const deck = ctx.createLinearGradient(-bw, 0, bw, 0);
  deck.addColorStop(0, "rgba(180,195,178,.32)");
  deck.addColorStop(.22, "rgba(249,246,225,.9)");
  deck.addColorStop(.55, "rgba(255,251,232,.94)");
  deck.addColorStop(1, "rgba(177,196,182,.34)");
  ctx.fillStyle = deck;
  ctx.fillRect(-bw, nose, bw * 2, h * .5);
  ctx.strokeStyle = "rgba(156,109,77,.55)";
  ctx.lineWidth = Math.max(1, bw * .012);
  ctx.beginPath(); ctx.moveTo(0, nose); ctx.lineTo(0, h * .09); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,247,.4)";
  ctx.lineWidth = Math.max(1, bw * .025);
  ctx.beginPath(); ctx.moveTo(-bw * .7, h * .04); ctx.quadraticCurveTo(-bw * .75, -h * .2, -bw * .2, -h * .34); ctx.stroke();
  for (let i = 0; i < 95; i++) {
    const fx = ((Math.sin(i * 91.7) * 43758.5453) % 1);
    const fy = Math.abs((Math.sin(i * 53.1) * 22578.1453) % 1);
    const x = fx * bw * .83;
    const y = -h * .25 + fy * h * .34;
    ctx.fillStyle = i % 2 ? "rgba(255,255,245,.25)" : "rgba(161,168,146,.12)";
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(.5, bw * .018), Math.max(.5, h * .0014), -.15, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = "#64877c";
  ctx.font = `bold ${Math.max(9, bw * .15)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("≈", 0, -h * .28);
  ctx.restore();
  ctx.restore();
}
function updateHud() {
  const wave = nearestWave(state.x, state.z);
  const incoming = incomingWave(state.x, state.z);
  const energy = state.riding ? clamp(100 - Math.abs(state.z - waveCenter(state.rideWave, state.x) - 2) * 9, 0, 100)
    : clamp(100 - Math.abs(wave.distance) * 6, 0, 100);
  $("energyFill").style.width = `${energy}%`;
  $("energyText").textContent = `${Math.round(energy)}%`;
  $("score").textContent = state.score.toLocaleString();
  $("coinsText").textContent = `${progress.balance.toLocaleString()} BLUE COINS · ${BOARD_TYPES[state.board.type].label}`;
  $("lastTrick").textContent = state.lastTrick;
  const isBarrel = insideBarrel();
  $("modeText").textContent = state.wipeoutTime > 0 ? "WIPEOUT" : state.returningToLineup ? "PADDLING OUT" : state.airborne ? "IN THE AIR" : isBarrel ? "IN THE BARREL" : state.riding && state.tuck > .5 ? "TUCKED" : state.riding ? "RIDING" : state.duck > .5 ? "DUCK DIVING" : "PADDLING";
  $("hint").textContent = state.returningToLineup ? "W paddle out  ·  Shift duck dive" : state.riding ? "W accelerate  ·  S brake  ·  A right / D left" : "W paddle  ·  Shift duck dive";
  $("modeIcon").textContent = state.riding ? "↗" : "〰";
  $("waveGuide").hidden = state.riding;
  $("pocketGuide").hidden = !state.riding;
  $("speedometer").hidden = !state.riding;
  if (state.riding) {
    const relativeSpeed = state.airborne > 0
      ? Math.hypot(state.airXVelocity, state.airZVelocity - waveVelocity(state.rideWave, state.x, state.airXVelocity))
      : state.rideSpeed;
    const speedPercent = Math.round(clamp(relativeSpeed / BOARD_TYPES[state.board.type].speed, 0, 1) * 100);
    $("speedText").textContent = `${Math.round(state.boardWorldSpeed * 3.6)} km/h`;
    $("speedFill").style.width = `${speedPercent}%`;
    $("speedMeter").setAttribute("aria-valuenow", speedPercent);
    const distance = clamp(state.z - waveCenter(state.rideWave, state.x), 0, FACE_WIDTH);
    const gap = waveSection(state.rideWave, state.x).gap;
    $("faceIndicator").style.left = `${distance / FACE_WIDTH * 100}%`;
    const balance = Math.round((1 - state.imbalance) * 100);
    $("balanceText").textContent = `${balance}%`;
    $("balanceFill").style.width = `${balance}%`;
    $("balanceMeter").setAttribute("aria-valuenow", balance);
    $("balanceMeter").classList.toggle("warning", balance <= 65 && balance > 30);
    $("balanceMeter").classList.toggle("danger", balance <= 30);
    const balanceAdvice = state.airborne > 0 ? "STEADY FOR LANDING"
      : state.balanceCause === "LOW SPEED" ? "BUILD SPEED"
      : state.balanceCause === "HIGH ON THE FACE" ? "STEER DOWN"
      : state.balanceCause === "WEIGHT SHIFT" ? "EASE THROTTLE"
      : state.balanceCause === "LANDING IMPACT" ? "HOLD A STEADY LINE" : "EASE OFF / TUCK";
    $("balanceDetail").textContent = state.balancePhase === "STABLE" ? "Stable"
      : state.balanceRecovering ? `Recovering from ${state.balanceCause.toLowerCase()}`
      : `${state.balanceCause} · ${balanceAdvice}`;
    $("pocketDistance").textContent = isBarrel ? `TUBE ${state.barrelTime.toFixed(1)}s`
      : distance < FACE_WIDTH * .25 ? "HIGH" : distance < FACE_WIDTH * .7 ? "MID FACE" : "BOTTOM";
    $("pocketInstruction").textContent = "W ACCELERATE · S BRAKE · SHIFT TUCK";
    const alongKey = waveDirection(state.rideWave) > 0 ? "A" : "D";
    $("pocketDetail").textContent = gap < 6 ? `WHITEWATER ${Math.max(0, Math.ceil(gap))} m behind · steer ${alongKey}!` : `Whitewater ${Math.ceil(gap)} m behind · ${alongKey} along the wave`;
  }
  const ready = canCatch(wave);
  $("waveGuide").classList.toggle("ready", ready);
  const returnDistance = Math.max(0, state.z - state.returnZ);
  $("guideHeading").textContent = state.returningToLineup ? "RETURN TO LINEUP" : "INCOMING WAVE";
  $("waveDistance").textContent = state.returningToLineup ? `${Math.ceil(returnDistance)} m` : incoming.distance < 1 ? "HERE" : `${Math.ceil(incoming.distance)} m`;
  $("waveProgress").style.width = `${state.returningToLineup ? clamp(100 - returnDistance / (PADDLE_OUT_DISTANCE + 4.32) * 100, 0, 100) : clamp(100 - incoming.distance / 55 * 100, 0, 100)}%`;
  if (state.wipeoutTime > 0) {
    $("waveInstruction").textContent = state.wipeoutReason;
    $("waveDetail").textContent = "Surface, then paddle back outside";
  } else if (state.washRemaining > .1) {
    $("waveInstruction").textContent = "APANHADO PELA ONDA";
    $("waveDetail").textContent = "A recuperar a posição de remada";
  } else if (!ready && incoming.distance > -1 && incoming.distance < 12 && state.duckDepth < 1.65) {
    $("waveInstruction").textContent = "SHIFT PARA DUCK DIVE";
    $("waveDetail").textContent = "Mergulha antes de a onda chegar";
  } else if (state.returningToLineup) {
    $("waveInstruction").textContent = Math.cos(state.heading) < -.55 ? "HOLD W TO PADDLE OUT" : "TURN A / D TOWARD THE SEA";
    $("waveDetail").textContent = "Reach the lineup before catching another wave";
  } else if (ready) {
    $("waveInstruction").textContent = "PRESS SPACE TO POP UP!";
    $("waveDetail").textContent = "Keep paddling as the wave reaches you";
  } else if (Math.cos(state.heading) <= .55) {
    $("waveInstruction").textContent = "Turn toward shore with A / D";
    $("waveDetail").textContent = "Face away from the incoming wave to catch it";
  } else if (state.duck > .2) {
    $("waveInstruction").textContent = "Release Shift to paddle for the wave";
    $("waveDetail").textContent = "Duck dive to go under instead";
  } else {
    $("waveInstruction").textContent = incoming.distance < 18 ? "HOLD W — PADDLE NOW" : "Hold W to paddle toward shore";
    $("waveDetail").textContent = Math.cos(state.heading) > .55 ? "The wave is approaching from behind" : "Watch the live view for the next swell";
  }
  const message = $("centerMessage");
  if (!state.riding && ready) {
    message.innerHTML = "<b>Catch it!</b>\nPRESS SPACE TO POP UP";
  } else if (state.time < state.noticeUntil) {
    message.innerHTML = state.notice;
  } else {
    message.textContent = "";
  }
}
let lastFrame = 0;
let lastPreview = 0;
function renderWavePreview(timestamp) {
  if (!state.started || state.riding || timestamp - lastPreview < 150) return;
  lastPreview = timestamp;
  const width = state.width, height = state.height;
  state.width = preview.width;
  state.height = preview.height;
  ctx = previewContext;
  const camera = {
    angle: Math.PI,
    y: waterHeight(state.x, state.z) + 1.4,
    horizon: state.height * .44,
    focal: state.width * .42
  };
  drawSky(camera);
  drawWater(camera);
  drawTubes(camera);
  drawSpray(camera);
  state.width = width;
  state.height = height;
}
function cameraDirection() {
  if (keys.has("KeyB")) return state.heading + Math.PI;
  const angle = state.heading + state.look;
  if (!state.riding || state.barrelView <= 0 || Math.sin(state.heading) * waveDirection(state.rideWave) <= .2 || Math.abs(state.look) > .15) return angle;
  const ahead = 22 * waveDirection(state.rideWave);
  const offset = waveCenter(state.rideWave, state.x + ahead) - waveCenter(state.rideWave, state.x) - 1;
  const downLine = Math.atan2(ahead, offset);
  return angle + angleDistance(downLine, angle) * state.barrelView;
}
let cameraRig = null;
function barrelOpeningAngle(camera, preferred) {
  let bestAngle = preferred, bestScore = -Infinity;
  for (let step = -4; step <= 4; step++) {
    const angle = preferred + step * .035;
    let score = 0;
    for (let distance = 1; distance <= 40; distance += 2) {
      const x = camera.x + Math.sin(angle) * distance;
      const z = camera.z + Math.cos(angle) * distance;
      const section = waveSection(state.rideWave, x);
      const d = z - waveCenter(state.rideWave, x);
      const chop = waterChop(x, z) * (1 + section.foam);
      if (waveFaceHeight(d, section) + chop > camera.y - .05 || section.foam > .5) break;
      if (d > 0 && d < section.reach) {
        const t = Math.acos(1 - 2 * d / section.reach) / Math.PI;
        const roll = Math.sin(x * .16 - state.time * 1.3 + state.rideWave);
        if (lipHeight(t, roll, section) + chop < camera.y + .05) break;
      } else if (d >= section.reach && section.gap > 0) {
        score = 45 - distance * .2;
        break;
      } else {
        break;
      }
      score = distance;
    }
    score -= Math.abs(step) * .8;
    if (score > bestScore) { bestScore = score; bestAngle = angle; }
  }
  return bestAngle;
}
function cameraBarrelRoof(x, z) {
  const section = waveSection(state.rideWave, x);
  return section.foam >= .12 ? null : waveLipHeight(state.rideWave, x, z, section);
}
function makeCamera(dt) {
  const angle = cameraDirection();
  const air = state.airborne > 0 ? Math.max(0, state.airHeight - waterHeight(state.x, state.z)) : 0;
  const airFrame = clamp(air / 2, 0, 1);
  const base = waterHeight(state.x, state.z);
  const camera = {
    x: state.x, z: state.z, angle,
    y: base + (state.riding ? riderEyeHeight() : 1.05) - state.duckDepth
      - (state.wipeoutTime > 0 ? .8 : 0) + air,
    horizon: state.height * .44,
    focal: Math.min(state.width * .7, state.height * .9) * (1 - state.tuck * .22) * (1 - airFrame * .08)
  };
  const pitch = clamp((state.lookPitch || 0) + (!state.thirdPerson && state.riding ? .2 : 0), -.6, 1.15);
  camera.horizon -= Math.tan(pitch) * camera.focal;
  if (!state.thirdPerson || state.wipeoutTime > 0) {
    cameraRig = null;
    return camera;
  }
  const inBarrel = insideBarrel();
  const distance = state.riding ? 3.8 - state.barrelView * 1.15 + airFrame * 1.1 : 3.8;
  if (!cameraRig || Math.hypot(cameraRig.x - state.x, cameraRig.z - state.z) > 10) {
    cameraRig = { x: state.x - Math.sin(angle) * distance,
      z: state.z - Math.cos(angle) * distance, angle, y: base + 1.6 + air };
  }
  const blend = 1 - Math.exp(-Math.max(dt, .016) * 9);
  cameraRig.angle += angleDistance(angle, cameraRig.angle) * blend;
  let targetX = state.x - Math.sin(cameraRig.angle) * distance;
  let targetZ = state.z - Math.cos(cameraRig.angle) * distance;
  if (inBarrel) {
    for (let i = 0; i < 8; i++) {
      const roof = cameraBarrelRoof(targetX, targetZ);
      if (roof !== null && roof - waterHeight(targetX, targetZ) > .9) break;
      targetX = (targetX + state.x) / 2;
      targetZ = (targetZ + state.z) / 2;
    }
    const roof = cameraBarrelRoof(targetX, targetZ);
    if (roof === null || roof - waterHeight(targetX, targetZ) < .4) {
      targetX = state.x;
      targetZ = state.z;
    }
  }
  cameraRig.x += (targetX - cameraRig.x) * blend;
  cameraRig.z += (targetZ - cameraRig.z) * blend;
  if (inBarrel) {
    const roof = cameraBarrelRoof(cameraRig.x, cameraRig.z);
    if (roof === null || roof - waterHeight(cameraRig.x, cameraRig.z) < .4) {
      cameraRig.x = targetX;
      cameraRig.z = targetZ;
    }
  }
  const cameraSurface = state.riding ? base : waterHeight(cameraRig.x, cameraRig.z);
  cameraRig.y += (cameraSurface + (state.riding ? 1.55 - state.tuck * .55 : 1.25 - state.duckDepth) + air - cameraRig.y) * blend;
  camera.x = cameraRig.x;
  camera.z = cameraRig.z;
  camera.angle = cameraRig.angle;
  let floor = waterHeight(camera.x, camera.z) + .22;
  camera.y = state.duckDepth > .3 && !state.riding ? cameraRig.y : Math.max(floor, cameraRig.y);
  if (inBarrel) {
    const roof = cameraBarrelRoof(camera.x, camera.z);
    if (roof !== null) {
      camera.y = clamp(camera.y, floor, Math.max(floor, roof - .15));
    }
  }
  const focusY = base + (state.riding ? Math.max(.35, riderEyeHeight() * .6) : .45 - state.duckDepth) + air;
  for (let attempt = 0; attempt < (state.duckDepth > .3 && !state.riding ? 0 : 6); attempt++) {
    let clear = true;
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      const x = camera.x + (state.x - camera.x) * t;
      const z = camera.z + (state.z - camera.z) * t;
      const y = camera.y + (focusY - camera.y) * t;
      if (y < waterHeight(x, z) + .08) { clear = false; break; }
      if (inBarrel) {
        const roof = cameraBarrelRoof(x, z);
        if (roof === null || y > roof - .08) { clear = false; break; }
      }
    }
    if (clear) break;
    camera.x = (camera.x + state.x) / 2;
    camera.z = (camera.z + state.z) / 2;
    floor = waterHeight(camera.x, camera.z) + .22;
    camera.y = Math.max(floor, camera.y);
    if (inBarrel) {
      const roof = cameraBarrelRoof(camera.x, camera.z);
      if (roof !== null) camera.y = clamp(camera.y, floor, Math.max(floor, roof - .15));
    }
  }
  if (inBarrel) {
    if (state.barrelView > .2 && Math.abs(state.look) < .15 && !keys.has("KeyB")) {
      const target = barrelOpeningAngle(camera, cameraRig.angle);
      if (cameraRig.openAngle === undefined) cameraRig.openAngle = cameraRig.angle;
      cameraRig.openAngle += angleDistance(target, cameraRig.openAngle) * blend;
      camera.angle += angleDistance(cameraRig.openAngle, camera.angle) * state.barrelView;
    } else {
      cameraRig.openAngle = cameraRig.angle;
    }
  }
  return camera;
}
const replay = { frames: [], active: false, playing: false, cursor: 0, backup: null, hudHidden: false };
function replaySnapshot() {
  return { state: { ...state, board: { ...state.board }, pump: { ...state.pump } },
    keys: [...keys], wake: wakeTrail.map(point => ({ ...point })),
    splashes: boardSplashes.map(point => ({ ...point })) };
}
function applyReplaySnapshot(snapshot) {
  const { width, height, dpr } = state;
  Object.assign(state, snapshot.state, { board: { ...snapshot.state.board }, pump: { ...snapshot.state.pump } });
  Object.assign(state, { width, height, dpr });
  keys.clear();
  for (const key of snapshot.keys) keys.add(key);
  wakeTrail.splice(0, wakeTrail.length, ...snapshot.wake.map(point => ({ ...point })));
  boardSplashes.splice(0, boardSplashes.length, ...snapshot.splashes.map(point => ({ ...point })));
}
function recordReplay() {
  if (!state.started || state.paused || replay.active) return;
  const frames = replay.frames, last = frames[frames.length - 1];
  if (last && state.time - last.state.time < .05) return;
  frames.push(replaySnapshot());
  while (frames.length > 1 && state.time - frames[0].state.time > 15) frames.shift();
}
function stopReplay() {
  if (!replay.active) return;
  applyReplaySnapshot(replay.backup);
  keys.clear();
  replay.active = false;
  replay.backup = null;
  document.body.classList.remove("replay-active");
  document.body.classList.remove("replay-hide-hud");
  cameraRig = null;
  $("replayControls").hidden = true;
  $("hud").hidden = false;
  $("replayHideHud").textContent = "HIDE HUD";
}
function startReplay() {
  if (replay.active || state.paused || replay.frames.length < 2) {
    if (!replay.active) notice("SURF A LITTLE LONGER TO RECORD A REPLAY", 2);
    return;
  }
  replay.backup = replaySnapshot();
  replay.cursor = 0;
  replay.active = true;
  replay.playing = true;
  replay.hudHidden = false;
  document.body.classList.add("replay-active");
  $("replayPause").textContent = "PAUSE";
  $("replayControls").hidden = false;
  cameraRig = null;
}
function replayFrame(dt) {
  const frames = replay.frames;
  const duration = frames[frames.length - 1].state.time - frames[0].state.time;
  if (replay.playing) replay.cursor = Math.min(duration, replay.cursor + dt * .5);
  if (replay.cursor >= duration) {
    replay.playing = false;
    $("replayPause").textContent = "PLAY";
  }
  const target = frames[0].state.time + replay.cursor;
  let low = 0, high = frames.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (frames[mid].state.time <= target) low = mid; else high = mid - 1;
  }
  applyReplaySnapshot(frames[low]);
  const next = frames[Math.min(low + 1, frames.length - 1)];
  const previous = frames[low].state;
  const span = next.state.time - previous.time;
  const mix = span > 0 ? clamp((target - previous.time) / span, 0, 1) : 0;
  for (const key of ["time", "x", "z", "airHeight", "airVelocity", "duck", "duckDepth", "duckPitch",
    "boardPitch", "boardRoll", "boardLean", "bodyCrouch", "weightShift", "imbalance", "yawRate",
    "rideSpeed", "boardWorldSpeed", "tuck", "barrelView", "faceMotion", "trickMotion", "wipeoutTime"]) {
    state[key] = previous[key] + (next.state[key] - previous[key]) * mix;
  }
  for (const key of ["heading", "look"]) {
    state[key] = previous[key] + angleDistance(next.state[key], previous[key]) * mix;
  }
  state.pump.compression = previous.pump.compression + (next.state.pump.compression - previous.pump.compression) * mix;
  state.thirdPerson = true;
  $("replayTime").textContent = `${replay.cursor.toFixed(1)} / ${duration.toFixed(1)} s`;
  const view = makeCamera(dt);
  const mode = $("replayCamera").value;
  if (mode === "side") {
    const a = state.heading;
    view.x = state.x + Math.cos(a) * 5;
    view.z = state.z - Math.sin(a) * 5;
    view.y = waterHeight(state.x, state.z) + 2.2;
    view.angle = Math.atan2(state.x - view.x, state.z - view.z);
  } else if (mode === "tube") {
    view.x = state.x;
    view.z = state.z;
    view.y = waterHeight(state.x, state.z) + riderEyeHeight();
    view.angle = cameraDirection();
  }
  return view;
}
$("replayButton").addEventListener("click", startReplay);
$("replayClose").addEventListener("click", stopReplay);
$("replayPause").addEventListener("click", () => {
  if (replay.cursor >= replay.frames[replay.frames.length - 1].state.time - replay.frames[0].state.time) replay.cursor = 0;
  replay.playing = !replay.playing;
  $("replayPause").textContent = replay.playing ? "PAUSE" : "PLAY";
});
$("replayHideHud").addEventListener("click", () => {
  replay.hudHidden = !replay.hudHidden;
  document.body.classList.toggle("replay-hide-hud", replay.hudHidden);
  $("replayHideHud").textContent = replay.hudHidden ? "SHOW HUD" : "HIDE HUD";
});
let fpsStart = 0, fpsFrames = 0;
function frame(timestamp) {
  const dt = lastFrame ? Math.min((timestamp - lastFrame) / 1000, .05) : 0;
  lastFrame = timestamp;
  if (showFps) {
    if (!fpsStart) fpsStart = timestamp;
    fpsFrames++;
    if (timestamp - fpsStart >= 1000) {
      $("fpsCounter").textContent = `${Math.round(fpsFrames * 1000 / (timestamp - fpsStart))} FPS`;
      fpsFrames = 0; fpsStart = timestamp;
    }
  }
  if (!replay.active) { update(dt); recordReplay(); }
  if (!state.paused && !replay.active) lensEffect.update(dt);
  const camera = replay.active ? replayFrame(dt) : makeCamera(dt);
  updateOceanAudio(timestamp);
  surfRenderer.render(camera);
  const cameraDepth = Math.max(0, waterHeight(camera.x, camera.z) - camera.y);
  $("underwater").style.opacity = state.wipeoutTime > 0 ? .6 : clamp(cameraDepth * .22, 0, .45);
  if (state.started) updateHud();
  renderWavePreview(timestamp);
  requestAnimationFrame(frame);
}
window.addEventListener("resize", resize);
window.addEventListener("blur", () => keys.clear());
window.addEventListener("keydown", event => {
  if (!state.started || state.paused || replay.active) return;
  if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ShiftLeft", "ShiftRight"].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === "Space") popUp();
  if (event.code === "KeyR") resetPosition();
  if (event.code === "KeyV") setCameraPreference(!state.thirdPerson);
  if (event.code === "KeyG") setCameraDrops(!cameraDropsEnabled, true);
});
window.addEventListener("keyup", event => keys.delete(event.code));
canvas.addEventListener("pointerdown", event => { state.dragX = event.clientX; state.dragY = event.clientY; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener("pointermove", event => {
  if (state.dragX === null) return;
  state.look = clamp(state.look + (event.clientX - state.dragX) * .004, -Math.PI, Math.PI);
  state.lookPitch = clamp(state.lookPitch + (event.clientY - state.dragY) * .004, -.6, 1.05);
  state.dragX = event.clientX;
  state.dragY = event.clientY;
});
canvas.addEventListener("pointerup", () => { state.dragX = null; state.dragY = null; });
canvas.addEventListener("pointercancel", () => { state.dragX = null; state.dragY = null; });
$("startButton").addEventListener("click", start);
$("heatButton").addEventListener("click", () => {
  practice.active = false; $("practiceHud").hidden = true;
  heat.active = true; heat.remaining = 120; heat.scores = []; heat.waveStart = state.riding ? state.score : null;
  $("heatHud").hidden = false;
  start();
  notice("<b>SOLO HEAT</b>\nTWO MINUTES · BEST TWO WAVES", 3);
});
function resetPractice() {
  const exercise = practice.exercise;
  heat.active = false; $("heatHud").hidden = true;
  keys.clear(); resetRideDynamics(); passedWaves.clear(); replay.frames.length = 0;
  Object.assign(state, { time: 20, started: true, paused: false, riding: exercise !== "catch" && exercise !== "dive",
    rideWave: 0, rideTime: 6, rideSpeed: 8, speed: 0, wipeoutTime: 0, returningToLineup: false,
    duck: 0, duckDepth: 0, duckPitch: 0, washRemaining: 0, washDrag: 0, tuck: 0, faceMotion: 0,
    barrelTime: 0, barrelAward: 0, barrelView: 0, look: 0, trickMotion: 0, lastWave: null });
  const direction = waveDirection(0);
  state.x = peelPosition(0) + direction * (exercise === "cutback" ? 30 : 15);
  state.heading = state.riding ? direction * Math.PI / 2 : exercise === "dive" ? Math.PI : 0;
  state.z = waveCenter(0, state.x) + (state.riding ? FACE_WIDTH * .4 : 12);
  practice.complete = false;
  $("practiceText").textContent = PRACTICE_TIPS[exercise];
  wakeTrail.length = 0; boardSplashes.length = 0; cameraRig = null;
}
$("practiceButton").addEventListener("click", () => {
  practice.exercise = $("practiceChoice").value;
  practice.active = true;
  start(); resetPractice(); $("practiceHud").hidden = false;
});
$("practiceRepeat").addEventListener("click", resetPractice);
$("practiceClose").addEventListener("click", () => { practice.active = false; $("practiceHud").hidden = true; });
$("menuButton").addEventListener("click", () => {
  state.paused = true;
  keys.clear();
  $("intro").hidden = false;
  $("hud").hidden = true;
  $("startButton").innerHTML = "RESUME SURF <span>↗</span>";
});
$("helpButton").addEventListener("click", () => { state.paused = true; keys.clear(); $("help").hidden = false; });
$("closeHelp").addEventListener("click", () => { state.paused = false; $("help").hidden = true; });
const sensitivityDescriptions = {
  normal: "Normal offers progressive, balanced steering.",
  fast: "Fast gives you a more direct, responsive turn.",
  pro: "Pro offers the quickest, tightest turns."
};
const sensitivityStorageKey = "blue-hour-steering-sensitivity";
const cameraDropsStorageKey = "blue-hour-camera-drops";
const graphicsStorageKey = "blue-hour-graphics";
const cameraStorageKey = "blue-hour-camera";
const cameraTiltStorageKey = "blue-hour-reduced-camera-tilt";
const volumeStorageKey = "blue-hour-volume";
const soundEffectsStorageKey = "blue-hour-sound-effects";
const fpsStorageKey = "blue-hour-show-fps";
let soundEffectsEnabled = true;
let showFps = false;
function storageUnavailable(error) {
  console.warn("Steering sensitivity could not be saved or loaded", error);
  $("settingsStatus").textContent = "Sensitivity is available for this session only.";
}
try {
  const savedSensitivity = localStorage.getItem(sensitivityStorageKey);
  if (Object.prototype.hasOwnProperty.call(SENSITIVITY, savedSensitivity)) state.sensitivity = savedSensitivity;
  cameraDropsEnabled = localStorage.getItem(cameraDropsStorageKey) !== "off";
  const graphics = localStorage.getItem(graphicsStorageKey);
  if (["auto", "low", "high"].includes(graphics)) state.graphicsQuality = graphics;
  const camera = localStorage.getItem(cameraStorageKey);
  if (["first", "third"].includes(camera)) state.thirdPerson = camera === "third";
  state.reducedCameraTilt = localStorage.getItem(cameraTiltStorageKey) === "on";
  const volume = localStorage.getItem(volumeStorageKey);
  if (volume !== null && Number.isFinite(Number(volume)) && Number(volume) >= 0 && Number(volume) <= 1) state.volume = Number(volume);
  soundEffectsEnabled = localStorage.getItem(soundEffectsStorageKey) !== "off";
  showFps = localStorage.getItem(fpsStorageKey) === "on";
} catch (error) {
  storageUnavailable(error);
}
function setCameraDrops(enabled, announce = false) {
  cameraDropsEnabled = enabled;
  $("cameraDrops").checked = enabled;
  lensEffect.setEnabled(enabled);
  try {
    localStorage.setItem(cameraDropsStorageKey, enabled ? "on" : "off");
  } catch (error) {
    console.warn("Camera droplets preference could not be saved", error);
    $("settingsStatus").textContent = "Camera droplets preference is available for this session only.";
  }
  if (announce) notice(enabled ? "Gotas na câmara: Ligadas" : "Gotas na câmara: Desligadas", 2);
}
lensEffect.setEnabled(cameraDropsEnabled);
$("cameraDrops").checked = cameraDropsEnabled;
$("cameraDrops").addEventListener("change", event => setCameraDrops(event.target.checked));
$("graphicsQuality").value = state.graphicsQuality;
$("cameraPreference").value = state.thirdPerson ? "third" : "first";
$("reducedCameraTilt").checked = state.reducedCameraTilt;
$("volume").value = state.volume;
$("soundEffects").checked = soundEffectsEnabled;
$("showFps").checked = showFps;
$("fpsCounter").hidden = !showFps;
function saveSetting(key, value) {
  try { localStorage.setItem(key, value); }
  catch (error) { console.warn("Unable to save setting", error); $("settingsStatus").textContent = "Settings are available for this session only."; }
}
function setCameraPreference(thirdPerson) {
  state.thirdPerson = thirdPerson;
  cameraRig = null;
  $("cameraPreference").value = thirdPerson ? "third" : "first";
  saveSetting(cameraStorageKey, thirdPerson ? "third" : "first");
}
$("graphicsQuality").addEventListener("change", event => {
  const value = event.target.value;
  if (!["auto", "low", "high"].includes(value)) return;
  state.graphicsQuality = value;
  if (surfRenderer) { surfRenderer.setQuality(value); resize(); }
  saveSetting(graphicsStorageKey, value);
});
$("cameraPreference").addEventListener("change", event => setCameraPreference(event.target.value === "third"));
$("reducedCameraTilt").addEventListener("change", event => {
  state.reducedCameraTilt = event.target.checked;
  saveSetting(cameraTiltStorageKey, state.reducedCameraTilt ? "on" : "off");
});
let oceanAudio = null;
let lastAudioUpdate = 0;
function startOceanAudio() {
  if (oceanAudio) {
    if (oceanAudio.context.state === "suspended") oceanAudio.context.resume().catch(error => console.warn("Ocean audio could not resume", error));
    return;
  }
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) { $("settingsStatus").textContent = "Ocean audio is unavailable in this browser."; return; }
  try {
    const context = new AudioContext();
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    const effectFilter = context.createBiquadFilter(), effectGain = context.createGain(), cueGain = context.createGain();
    source.buffer = buffer; source.loop = true; filter.type = "lowpass"; filter.frequency.value = 350;
    effectFilter.type = "bandpass"; effectFilter.frequency.value = 750;
    effectGain.gain.value = 0; cueGain.gain.value = 0;
    gain.gain.value = state.volume * .08;
    source.connect(filter); filter.connect(gain); gain.connect(context.destination); source.start();
    source.connect(effectFilter); effectFilter.connect(effectGain); effectGain.connect(context.destination);
    effectFilter.connect(cueGain); cueGain.connect(context.destination);
    oceanAudio = { context, gain, effectFilter, effectGain, cueGain };
    if (context.state === "suspended") context.resume().catch(error => console.warn("Ocean audio could not start", error));
  } catch (error) {
    console.warn("Ocean audio is unavailable", error);
    $("settingsStatus").textContent = "Ocean audio is unavailable in this browser.";
  }
}
  function audioEvent(intensity) {
    if (!oceanAudio || !soundEffectsEnabled || replay.active) return;
    const { context, cueGain } = oceanAudio;
    const now = context.currentTime;
    cueGain.gain.cancelScheduledValues(now);
    cueGain.gain.setValueAtTime(state.volume * .18 * clamp(intensity, 0, 1), now);
    cueGain.gain.setTargetAtTime(0, now, .16);
  }
  function updateOceanAudio(timestamp) {
    if (!oceanAudio || timestamp - lastAudioUpdate < 100) return;
    lastAudioUpdate = timestamp;
    const { context, effectFilter, effectGain } = oceanAudio;
    const enabled = soundEffectsEnabled && state.started && !state.paused && !replay.active;
    const paddling = !state.riding && keys.has("KeyW") ? .25 : 0;
    const rail = state.riding && state.airborne <= 0 ? clamp(state.rideSpeed / 15 + Math.abs(state.yawRate) * .15, 0, 1) : 0;
    const submerged = clamp(state.duckDepth / 3, 0, 1);
    const intensity = enabled ? Math.max(paddling, rail, submerged * .4) : 0;
    effectGain.gain.setTargetAtTime(state.volume * .055 * intensity, context.currentTime, .08);
    effectFilter.frequency.setTargetAtTime(submerged > .2 ? 300 : 500 + rail * 1100, context.currentTime, .08);
  }
  $("soundEffects").addEventListener("change", event => {
    soundEffectsEnabled = event.target.checked;
    saveSetting(soundEffectsStorageKey, soundEffectsEnabled ? "on" : "off");
    if (!soundEffectsEnabled && oceanAudio) {
      oceanAudio.cueGain.gain.cancelScheduledValues(oceanAudio.context.currentTime);
      oceanAudio.cueGain.gain.setValueAtTime(0, oceanAudio.context.currentTime);
      oceanAudio.effectGain.gain.setValueAtTime(0, oceanAudio.context.currentTime);
    }
  });
  $("showFps").addEventListener("change", event => {
    showFps = event.target.checked;
    $("fpsCounter").hidden = !showFps;
    fpsFrames = 0; fpsStart = 0;
    saveSetting(fpsStorageKey, showFps ? "on" : "off");
  });
$("volume").addEventListener("input", event => {
  const value = Number(event.target.value);
  if (!Number.isFinite(value) || value < 0 || value > 1) return;
  state.volume = value;
  if (oceanAudio) oceanAudio.gain.gain.setTargetAtTime(value * .08, oceanAudio.context.currentTime, .05);
  saveSetting(volumeStorageKey, String(value));
});
function updateSensitivitySetting() {
  $("sensitivity").value = state.sensitivity;
  $("sensitivityDescription").textContent = sensitivityDescriptions[state.sensitivity];
}
updateSensitivitySetting();
$("sensitivity").addEventListener("change", event => {
  const value = event.target.value;
  if (!Object.prototype.hasOwnProperty.call(SENSITIVITY, value)) {
    console.error("Invalid steering sensitivity", value);
    $("settingsStatus").textContent = "Invalid sensitivity selection.";
    updateSensitivitySetting();
    return;
  }
  state.sensitivity = value;
  updateSensitivitySetting();
  try {
    localStorage.setItem(sensitivityStorageKey, value);
    $("settingsStatus").textContent = "";
  } catch (error) {
    storageUnavailable(error);
  }
});
let settingsOpener = null, settingsWasPaused = false;
function openSettings(event) {
  settingsOpener = event.currentTarget;
  settingsWasPaused = state.paused;
  state.paused = true;
  keys.clear();
  $("settings").hidden = false;
  $("sensitivity").focus();
}
$("settingsButton").addEventListener("click", openSettings);
$("settingsIntroButton").addEventListener("click", openSettings);
$("closeSettings").addEventListener("click", () => {
  keys.clear();
  state.paused = settingsWasPaused;
  $("settings").hidden = true;
  if (settingsOpener) settingsOpener.focus();
});
const boardStorageKey = "blue-hour-board";
const surferStorageKey = "blue-hour-surfer";
let surferStyle = { color: "#24474e", panel: "#18333b" };
try {
  const raw = localStorage.getItem(surferStorageKey);
  if (raw) {
    const saved = JSON.parse(raw);
    if (saved && /^#[0-9a-f]{6}$/i.test(saved.color) && /^#[0-9a-f]{6}$/i.test(saved.panel))
      surferStyle = { color: saved.color, panel: saved.panel };
    else console.warn("Invalid surfer appearance; using defaults");
  }
} catch (error) {
  console.warn("Unable to load surfer appearance", error);
  $("boardStatus").textContent = "Surfer appearance could not be loaded.";
}
function requiredBoardLevel(board) {
  return Math.max(BOARD_LEVELS[board.type] || 1, board.pattern === "bands" ? 3 : 1,
    board.decor === "sun" ? 10 : board.decor === "star" ? 20 : 1);
}
try {
  const saved = localStorage.getItem(boardStorageKey);
  if (saved) {
    const config = JSON.parse(saved);
    if (validBoard(config) && requiredBoardLevel(config) <= progress.level
      && (!SHOP_BOARDS[config.type] || (progress.data.economy.owned.includes(config.type)
        && progress.data.economy.equipped === config.type))) state.board = config;
    else console.warn("Invalid saved board; using the default board");
  }
} catch (error) {
  console.warn("Unable to load saved board", error);
  $("boardStatus").textContent = "Board preference could not be loaded.";
}
const boardFields = { type: "boardType", primary: "boardPrimary", secondary: "boardSecondary", fins: "boardFins",
  pattern: "boardPattern", finish: "boardFinish", deck: "boardDeck", decor: "boardDecor" };
for (const [id, entry] of Object.entries(SHOP_BOARDS)) {
  const option = document.createElement("option");
  option.value = id;
  option.textContent = `${entry.label} · ${entry.stars}★ · ${entry.price} coins`;
  $("boardType").appendChild(option);
}
let boardPreview = null, previewModel = null, previewAngle = .45, previewDrag = null, boardWasPaused = false;
let previewFrame = null, previewTime = null;
function boardDraft() {
  return Object.fromEntries(Object.entries(boardFields).map(([key, id]) => [key, $(id).value]));
}
function renderBoardPreview() {
  const draft = boardDraft();
  if (!validBoard(draft)) return;
  const requiredLevel = requiredBoardLevel(draft);
  const item = SHOP_BOARDS[draft.type];
  const owned = !item || progress.data.economy.owned.includes(draft.type);
  const locked = progress.level < requiredLevel || !owned;
  $("equipBoard").disabled = locked;
  $("buyBoard").hidden = !item || owned;
  $("buyBoard").disabled = !item || owned || progress.balance < item.price;
  $("buyBoard").textContent = item ? `BUY · ${item.price} BLUE COINS` : "BUY";
  $("boardStatus").textContent = progress.level < requiredLevel ? `Customisation unlocks at level ${requiredLevel}.`
    : item && !owned ? `${progress.balance} BLUE COINS available.` : "Owned";
  const board = BOARD_TYPES[draft.type];
  $("boardStats").textContent = item
    ? `Speed ${item.stats[0]}/10 · Acceleration ${item.stats[1]}/10 · Turns ${item.stats[2]}/10 · Stability ${item.stats[3]}/10 · Pumping ${item.stats[4]}/10`
    : `Speed ${board.speed} · Turn ${Math.round(board.turn * 100)}% · Stability ${Math.round(board.stability * 100)}% · Pump ${Math.round(board.pump * 100)}%`;
  if (!boardPreview) return;
  if (previewModel) { boardPreview.scene.remove(previewModel); previewModel.userData.dispose(); }
  previewModel = makeBoard(draft);
  previewModel.rotation.y = previewAngle;
  boardPreview.scene.add(previewModel);
  boardPreview.renderer.render(boardPreview.scene, boardPreview.camera);
}
function closeBoardMenu() {
  $("boardMenu").hidden = true;
  if (previewFrame !== null) cancelAnimationFrame(previewFrame);
  previewFrame = null;
  previewTime = null;
  if (previewModel) { previewModel.userData.dispose(); previewModel = null; }
  if (boardPreview) { boardPreview.renderer.dispose(); boardPreview = null; }
  const oldCanvas = $("boardPreview");
  const freshCanvas = oldCanvas.cloneNode(false);
  oldCanvas.replaceWith(freshCanvas);
  attachBoardPreviewHandlers(freshCanvas);
  state.paused = boardWasPaused;
  keys.clear();
  $("boardsButton").focus();
}
$("boardsButton").addEventListener("click", () => {
  boardWasPaused = state.paused;
  state.paused = true;
  keys.clear();
  for (const [key, id] of Object.entries(boardFields)) $(id).value = state.board[key];
  $("suitColor").value = surferStyle.color;
  $("suitPanel").value = surferStyle.panel;
  $("boardMenu").hidden = false;
  try {
    const renderer = new THREE.WebGLRenderer({ canvas: $("boardPreview"), antialias: true });
    renderer.setSize(360, 200, false);
    renderer.setClearColor(0x204e53);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x33515a, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(3, 5, 2); scene.add(light);
    const camera = new THREE.PerspectiveCamera(42, 1.8, .1, 50);
    camera.position.set(2.2, 3.5, 2.2); camera.lookAt(0, 0, 0);
    boardPreview = { renderer, scene, camera };
    renderBoardPreview();
    const animatePreview = timestamp => {
      if (!boardPreview) return;
      if (previewTime !== null && previewModel && previewDrag === null) {
        previewAngle += Math.min((timestamp - previewTime) / 1000, .1) * .35;
        previewModel.rotation.y = previewAngle;
        boardPreview.renderer.render(boardPreview.scene, boardPreview.camera);
      }
      previewTime = timestamp;
      previewFrame = requestAnimationFrame(animatePreview);
    };
    previewFrame = requestAnimationFrame(animatePreview);
  } catch (error) {
    console.error("Board preview unavailable", error);
    $("boardStatus").textContent = "3D preview unavailable; you can still equip a board.";
  }
});
for (const id of Object.values(boardFields)) $(id).addEventListener("input", renderBoardPreview);
$("boardType").addEventListener("change", () => {
  const item = SHOP_BOARDS[$("boardType").value];
  if (item) { $("boardPrimary").value = item.color; renderBoardPreview(); }
});
$("buyBoard").addEventListener("click", () => {
  if (!progress.purchase($("boardType").value)) {
    $("boardStatus").textContent = "Purchase unavailable.";
    return;
  }
  renderBoardPreview();
});
function attachBoardPreviewHandlers(element) {
  element.addEventListener("pointerdown", event => { previewDrag = event.clientX; element.setPointerCapture(event.pointerId); });
  element.addEventListener("pointermove", event => {
    if (previewDrag === null || !boardPreview || !previewModel) return;
    previewAngle += (event.clientX - previewDrag) * .01;
    previewDrag = event.clientX;
    previewModel.rotation.y = previewAngle;
    boardPreview.renderer.render(boardPreview.scene, boardPreview.camera);
  });
  for (const name of ["pointerup", "pointercancel"]) element.addEventListener(name, () => { previewDrag = null; });
}
attachBoardPreviewHandlers($("boardPreview"));
$("equipBoard").addEventListener("click", () => {
  const draft = boardDraft();
  if (!validBoard(draft)) { $("boardStatus").textContent = "Invalid board selection."; return; }
  const requiredLevel = requiredBoardLevel(draft);
  if (progress.level < requiredLevel) { $("boardStatus").textContent = "This board or customisation is locked."; return; }
  if (!progress.equip(SHOP_BOARDS[draft.type] ? draft.type : null)) {
    $("boardStatus").textContent = "Purchase this board before equipping it.";
    return;
  }
  state.board = draft;
  surferStyle = { color: $("suitColor").value, panel: $("suitPanel").value };
  replay.frames.length = 0;
  if (surfRenderer) { surfRenderer.setBoard(draft); surfRenderer.setSurferStyle(surferStyle); }
  try { localStorage.setItem(boardStorageKey, JSON.stringify(draft)); localStorage.setItem(surferStorageKey, JSON.stringify(surferStyle)); }
  catch (error) { console.warn("Unable to save board", error); $("boardStatus").textContent = "Board saved for this session only."; }
  closeBoardMenu();
});
$("closeBoard").addEventListener("click", closeBoardMenu);
let progressWasPaused = false;
function openProgress() {
  progressWasPaused = state.paused;
  state.paused = true;
  keys.clear();
  const level = progress.level, xp = progress.data.xp;
  const current = levelThreshold(level), next = level < 20 ? levelThreshold(level + 1) : current;
  $("levelText").textContent = `LEVEL ${level}`;
  $("xpText").textContent = level < 20 ? `${xp} XP · ${next - xp} XP to level ${level + 1}` : `${xp} XP · maximum level`;
  $("xpProgress").max = level < 20 ? next - current : 1;
  $("xpProgress").value = level < 20 ? xp - current : 1;
  $("unlocksText").textContent = `Boards: ${Object.keys(BOARD_LEVELS).filter(id => BOARD_LEVELS[id] <= level).map(id => BOARD_TYPES[id].label).join(", ")}. Locations: ${Object.keys(LOCATIONS).filter(id => LOCATIONS[id].level <= level).map(id => LOCATIONS[id].name).join(", ")}. Rewards: bands at level 3, sun at 10, exclusive star at 20.`;
  $("recordsText").textContent = `Best score: ${progress.data.records.score} · Longest barrel: ${progress.data.records.barrel}s`;
  $("challengeList").replaceChildren(...Object.entries(CHALLENGES).map(([id, challenge]) => {
    const item = document.createElement("li");
    item.textContent = `${progress.data.completed.includes(id) ? "✓" : "○"} ${challenge.label} · ${challenge.xp} XP`;
    return item;
  }));
  $("progressStatus").textContent = progress.warning;
  $("progressMenu").hidden = false;
}
$("progressButton").addEventListener("click", openProgress);
$("challengesButton").addEventListener("click", openProgress);
$("closeProgress").addEventListener("click", () => { $("progressMenu").hidden = true; state.paused = progressWasPaused; });
const locationStorageKey = "blue-hour-location";
function configureLocation(id, seed) {
  state.location = id;
  state.waveSeed = seed;
  const profile = LOCATIONS[id];
  WAVE_SPEED = profile.speed;
  WAVE_HEIGHT = profile.height;
  FACE_WIDTH = profile.width;
  LIP_REACH = profile.reach;
  PEEL_SPEED = profile.peel;
  document.querySelector(".location strong").textContent = profile.name.toUpperCase();
}
try {
  const saved = localStorage.getItem(locationStorageKey);
  if (saved) {
    const config = JSON.parse(saved);
    if (Object.prototype.hasOwnProperty.call(LOCATIONS, config.id) && LOCATIONS[config.id].level <= progress.level
      && Number.isInteger(config.seed) && config.seed >= 0 && config.seed <= 999999) configureLocation(config.id, config.seed);
    else console.warn("Invalid or locked saved location; using Teahupo'o");
  }
} catch (error) {
  console.warn("Unable to load saved location", error);
  $("locationStatus").textContent = "Location preference could not be loaded.";
}
function updateLocationMenu() {
  const id = $("locationChoice").value;
  const location = LOCATIONS[id];
  const locked = progress.level < location.level;
  $("equipLocation").disabled = locked;
  $("locationStatus").textContent = locked ? `Unlocks at level ${location.level}.` : "Unlocked";
  $("locationDescription").textContent = `Wave height ${location.height} m · peel ${location.peel} · ${location.direction > 0 ? "right" : "left"} break · ${location.length} m section`;
}
let locationWasPaused = false;
$("locationsButton").addEventListener("click", () => {
  locationWasPaused = state.paused;
  state.paused = true;
  keys.clear();
  $("locationChoice").value = state.location;
  $("waveSeed").value = state.waveSeed;
  updateLocationMenu();
  $("locationMenu").hidden = false;
});
$("locationChoice").addEventListener("change", updateLocationMenu);
function closeLocationMenu() { $("locationMenu").hidden = true; state.paused = locationWasPaused; }
$("closeLocation").addEventListener("click", closeLocationMenu);
$("equipLocation").addEventListener("click", () => {
  const id = $("locationChoice").value, seed = Number($("waveSeed").value);
  if (!Object.prototype.hasOwnProperty.call(LOCATIONS, id) || LOCATIONS[id].level > progress.level
    || !Number.isInteger(seed) || seed < 0 || seed > 999999 || $("waveSeed").value === "") {
    $("locationStatus").textContent = "Choose an unlocked location and a seed from 0 to 999999.";
    return;
  }
  finishHeatWave();
  configureLocation(id, seed);
  replay.frames.length = 0;
  state.time = 0; state.x = 0; state.z = 0; state.riding = false; state.lastWave = null;
  state.washRemaining = 0; state.washDrag = 0; state.duckDepth = 0; state.duckPitch = 0; passedWaves.clear();
  state.wipeoutTime = 0; state.returningToLineup = false; state.speed = 0;
  state.heading = 0; state.look = 0; state.duck = 0; state.tuck = 0; state.barrelView = 0;
  state.notice = ""; state.noticeUntil = 0; lastLensBarrel = -Infinity;
  resetRideDynamics();
  wakeTrail.length = 0; boardSplashes.length = 0; cameraRig = null;
  if (surfRenderer) surfRenderer.setLocation(id);
  try { localStorage.setItem(locationStorageKey, JSON.stringify({ id, seed })); }
  catch (error) { console.warn("Unable to save location", error); $("locationStatus").textContent = "Location saved for this session only."; }
  closeLocationMenu();
});
try {
  surfRenderer = createSurfRenderer(canvas);
  resize();
  requestAnimationFrame(frame);
} catch (error) {
  console.error("Unable to initialize the WebGL renderer", error);
  $("startButton").disabled = true;
  $("startButton").textContent = "WEBGL UNAVAILABLE";
  $("startButton").insertAdjacentText("afterend", " This game requires WebGL and the bundled Three.js library.");
}
