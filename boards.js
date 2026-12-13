"use strict";

const BOARD_TYPES = {
  shortboard: { label: "Shortboard", length: 2.48, width: .30, tail: .08, nose: .65, rocker: .11, thickness: .047, fins: 3, acceleration: 1, speed: 12.5, turn: 1, stability: 1, aerial: 1, pump: 1 },
  stepup: { label: "Step-up", length: 2.85, width: .28, tail: .06, nose: .5, rocker: .10, thickness: .052, fins: 3, acceleration: .96, speed: 13, turn: .88, stability: 1.15, aerial: .9, pump: .94 },
  gun: { label: "Gun", length: 3.35, width: .26, tail: .04, nose: .4, rocker: .08, thickness: .06, fins: 3, acceleration: .9, speed: 13.5, turn: .73, stability: 1.3, aerial: .75, pump: .8 },
  fish: { label: "Fish", length: 2.15, width: .36, tail: .19, nose: .8, rocker: .06, thickness: .055, fins: 2, acceleration: 1.12, speed: 11.8, turn: 1.07, stability: .88, aerial: .88, pump: 1.12 }
};
const SHOP_BOARDS = {
  beginner: { label: "BEGINNER", stars: 1, price: 0, stats: [3, 3, 4, 7, 3], color: "#e7d8b5" },
  flow: { label: "FLOW", stars: 2, price: 150, stats: [4, 4, 5, 7, 4], color: "#7bb8ab" },
  reef: { label: "REEF", stars: 3, price: 350, stats: [5, 5, 6, 6, 5], color: "#3d8b83" },
  carver: { label: "CARVER", stars: 4, price: 600, stats: [5, 6, 8, 5, 6], color: "#e2a35d" },
  turbo: { label: "TURBO", stars: 5, price: 1000, stats: [8, 8, 6, 5, 7], color: "#d4775d" },
  barrel_master: { label: "BARREL MASTER", stars: 6, price: 1600, stats: [8, 7, 7, 8, 7], color: "#347a99" },
  air_pro: { label: "AIR PRO", stars: 7, price: 2500, stats: [8, 9, 9, 5, 8], color: "#d8ca83" },
  elite: { label: "ELITE", stars: 8, price: 4000, stats: [9, 9, 9, 7, 9], color: "#7f8db8" },
  legend: { label: "LEGEND", stars: 9, price: 6500, stats: [10, 9, 9, 8, 9], color: "#b490ae" },
  blue_hour_pro: { label: "BLUE HOUR PRO", stars: 10, price: 10000, stats: [10, 10, 10, 9, 10], color: "#2b596e" }
};
Object.entries(SHOP_BOARDS).forEach(([id, entry], index) => {
  const [speed, acceleration, turn, stability, pump] = entry.stats;
  BOARD_TYPES[id] = {
    label: entry.label, length: 2.85 - index * .055, width: .34 - index * .005,
    tail: .15 - index * .008, nose: .75 - index * .025, rocker: .08 + index * .003,
    thickness: .055 - index * .0007, fins: index % 3 === 0 ? 2 : 3,
    speed: 10.4 + speed * .35, acceleration: .75 + acceleration * .05,
    turn: .68 + turn * .055, stability: .7 + stability * .055,
    aerial: .7 + (turn + acceleration) * .025, pump: .7 + pump * .06,
    lean: .8 + turn * .025, recovery: .8 + stability * .035
  };
});
const DEFAULT_BOARD = { type: "shortboard", primary: "#ecead9", secondary: "#314e50", fins: "#496b6d", pattern: "stripe", finish: "gloss", deck: "pad", decor: "none" };
function validBoard(value) {
  if (!value || typeof value !== "object" || !Object.hasOwnProperty.call(BOARD_TYPES, value.type)) return false;
  return ["primary", "secondary", "fins"].every(key => /^#[0-9a-f]{6}$/i.test(value[key]))
    && ["stripe", "solid", "bands"].includes(value.pattern)
    && ["gloss", "matte"].includes(value.finish)
    && ["pad", "plain"].includes(value.deck)
    && ["none", "sun", "star"].includes(value.decor);
}
function makeBoard(config) {
  const shape = BOARD_TYPES[config.type], group = new THREE.Group();
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 256; textureCanvas.height = 1024;
  const ctx = textureCanvas.getContext("2d");
  ctx.fillStyle = config.primary; ctx.fillRect(0, 0, 256, 1024);
  ctx.strokeStyle = "rgba(255,255,255,.035)";
  ctx.lineWidth = 1;
  for (let x = 0; x < 256; x += 4) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 1024); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(27,58,57,.04)";
  for (let y = 0; y < 1024; y += 6) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  ctx.fillStyle = "rgba(100,77,49,.20)";
  ctx.fillRect(127, 0, 2, 1024);
  ctx.fillStyle = config.secondary;
  if (config.pattern === "stripe") ctx.fillRect(119, 0, 18, 1024);
  if (config.pattern === "bands") for (let y = 220; y < 800; y += 180) ctx.fillRect(0, y, 256, 55);
  if (config.deck === "pad") {
    ctx.fillRect(48, 65, 160, 120);
    ctx.strokeStyle = "rgba(255,255,255,.3)";
    for (let y = 72; y < 185; y += 14) { ctx.beginPath(); ctx.moveTo(50, y); ctx.lineTo(206, y); ctx.stroke(); }
  }
  if (config.decor === "sun") {
    ctx.beginPath(); ctx.arc(128, 720, 45, 0, Math.PI * 2); ctx.fill();
  }
  if (config.decor === "star") {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + i * Math.PI / 5, radius = i % 2 ? 20 : 48;
      const x = 128 + Math.cos(angle) * radius, y = 720 + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const deck = new THREE.MeshPhysicalMaterial({ map: texture, roughness: config.finish === "gloss" ? .26 : .72,
    metalness: .02, clearcoat: config.finish === "gloss" ? .55 : .12, clearcoatRoughness: .28, side: THREE.DoubleSide });
  const finMaterial = new THREE.MeshStandardMaterial({ color: config.fins, roughness: .4, side: THREE.DoubleSide });
  const positions = [], uv = [], indices = [], segments = 80, cross = 24;
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const tail = Math.min(1, shape.tail + u * 7);
    const nose = Math.pow(Math.max(0, 1 - Math.pow(u, 1.8)), shape.nose);
    const width = shape.width * tail * nose;
    const z = (u - .48) * shape.length;
    const rocker = .035 + shape.rocker * Math.pow((u - .48) * 2, 2) * (u > .48 ? 1.15 : .75);
    for (let j = 0; j <= cross; j++) {
      const angle = j / cross * Math.PI * 2, across = Math.cos(angle), height = Math.sin(angle);
      const notch = config.type === "fish" ? .19 * (1 - smoothstep(0, .13, u)) * (1 - Math.abs(across)) : 0;
      positions.push(across * width, rocker + height * shape.thickness + (height < 0 ? .018 * (1 - across * across) : 0), z + notch);
      uv.push((across + 1) / 2, u);
    }
    if (i < segments) for (let j = 0; j < cross; j++) {
      const a = i * (cross + 1) + j, b = a + cross + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry, deck));
  const finGeometry = new THREE.BufferGeometry();
  finGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -.012, 0, -.26, -.006, -.24, -.11, -.004, -.27, .01, -.012, 0, .25,
    .012, 0, -.26, .006, -.24, -.11, .004, -.27, .01, .012, 0, .25
  ], 3));
  finGeometry.setIndex([0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0]);
  finGeometry.computeVertexNormals();
  const positionsX = shape.fins === 2 ? [-.16, .16] : [-.16, 0, .16];
  for (const x of positionsX) {
    const fin = new THREE.Mesh(finGeometry, finMaterial);
    fin.position.set(x, .05, -.48 * shape.length + .42);
    group.add(fin);
  }
  group.userData.dispose = () => { geometry.dispose(); finGeometry.dispose(); texture.dispose(); deck.dispose(); finMaterial.dispose(); };
  return group;
}
