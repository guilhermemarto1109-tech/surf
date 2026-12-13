"use strict";

const PROGRESS_KEY = "blue-hour-progress-v1";
const BOARD_LEVELS = { shortboard: 1, stepup: 5, fish: 10, gun: 15 };
const CHALLENGES = {
  tube: { label: "Ride a barrel for 5 seconds", xp: 100 },
  snaps: { label: "Land three snaps in one session", xp: 100 },
  aerial: { label: "Land an aerial", xp: 80 },
  clean: { label: "Finish a ride without falling", xp: 80 },
  score: { label: "Reach 1,000 session points", xp: 100 },
  combo: { label: "Link two different manoeuvres", xp: 100 }
};
function levelThreshold(level) {
  const n = Math.max(0, level - 1);
  return 60 * n + 20 * n * n;
}
function levelForXP(xp) {
  let level = 1;
  while (level < 20 && xp >= levelThreshold(level + 1)) level++;
  return level;
}
function createProgress() {
  let data = { version: 1, xp: 0, records: { score: 0, barrel: 0 }, completed: [] };
  let warning = "";
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (!saved || saved.version !== 1 || !Number.isFinite(saved.xp) || saved.xp < 0
        || !saved.records || !Number.isFinite(saved.records.score) || saved.records.score < 0
        || !Number.isFinite(saved.records.barrel) || saved.records.barrel < 0 || !Array.isArray(saved.completed)) {
        throw new Error("Invalid progress data");
      }
      data = { version: 1, xp: Math.min(1e8, Math.floor(saved.xp)),
        records: { score: Math.min(1e9, saved.records.score), barrel: Math.min(1e6, saved.records.barrel) },
        completed: [...new Set(saved.completed.filter(id => Object.prototype.hasOwnProperty.call(CHALLENGES, id)))] };
    }
  } catch (error) {
    console.warn("Unable to load progress; starting a new profile", error);
    warning = "Progress could not be loaded; a new profile is active.";
  }
  let sessionSnaps = 0, lastTrick = "", lastTrickTime = -Infinity;
  function save() {
    const level = levelForXP(data.xp);
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify({ ...data, level,
        unlockedBoards: Object.keys(BOARD_LEVELS).filter(id => BOARD_LEVELS[id] <= level),
        unlockedLocations: Object.keys(LOCATIONS).filter(id => LOCATIONS[id].level <= level) }));
    } catch (error) {
      console.warn("Unable to save progress", error);
      warning = "Progress is available for this session only.";
    }
  }
  function complete(id) {
    if (data.completed.includes(id)) return;
    data.completed.push(id);
    data.xp += CHALLENGES[id].xp;
  }
  function catchWave() { data.xp += 30; lastTrick = ""; lastTrickTime = -Infinity; save(); }
  function trick(label, points, time, score) {
    data.xp += Math.max(1, Math.round(points / 15));
    if (label === "SNAP" && ++sessionSnaps >= 3) complete("snaps");
    if (label === "AERIAL") complete("aerial");
    if (lastTrick && lastTrick !== label && time - lastTrickTime <= 12) { data.xp += 40; complete("combo"); }
    lastTrick = label; lastTrickTime = time;
    data.records.score = Math.max(data.records.score, score);
    if (score >= 1000) complete("score");
    save();
  }
  function barrel(seconds, score) {
    data.xp += 12;
    data.records.barrel = Math.max(data.records.barrel, seconds);
    data.records.score = Math.max(data.records.score, score);
    if (seconds >= 5) complete("tube");
    if (score >= 1000) complete("score");
    save();
  }
  function cleanRide() { data.xp += 25; complete("clean"); save(); }
  return { catchWave, trick, barrel, cleanRide, get data() { return data; },
    get level() { return levelForXP(data.xp); }, get warning() { return warning; } };
}
