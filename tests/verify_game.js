// Headless functional & balance test suite for Aether Bastion (index.html)
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const html = fs.readFileSync("index.html", "utf8");
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert(scriptMatch, "Missing <script> block");
const gameCode = scriptMatch[1];

function createSandbox() {
  const storage = new Map();
  const makeEl = () => ({
    style: {}, textContent: "", innerHTML: "", children: [], dataset: {}, className: "", disabled: false,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    addEventListener() {}, remove() {}, appendChild(c) { this.children.push(c); },
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 960, height: 600 }; },
    getContext() {
      return new Proxy({}, {
        get: (_, prop) => (prop === "createRadialGradient" || prop === "createLinearGradient")
          ? () => ({ addColorStop() {} })
          : () => {}
      });
    },
    click() {}
  });
  const els = new Map();
  const document = {
    getElementById(id) { if (!els.has(id)) els.set(id, makeEl()); return els.get(id); },
    createElement() { return makeEl(); },
    querySelectorAll() { return []; }
  };
  let fakeNow = 1000;
  const ctx = {
    document,
    window: { addEventListener() {}, AudioContext: null, webkitAudioContext: null },
    localStorage: {
      getItem: (k) => storage.has(k) ? storage.get(k) : null,
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    performance: { now: () => fakeNow },
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    clearTimeout: () => {},
    Math, JSON, Set, Map, Array, Object, Number, String, Boolean, Error, console
  };
  vm.createContext(ctx);
  vm.runInContext(gameCode, ctx);
  return { ctx, storage };
}

const { ctx } = createSandbox();

const mapCheck = vm.runInContext(`
  MAPS.map(m => {
    const paths = m.isMaze
      ? m.spawns.map(sp => bfsPath(sp, m.goal, getObstacleSet(m)))
      : m.fixedPaths.map(expandPolyline);
    const valid = paths.every(p => {
      if (!p || p.length < 2) return false;
      for (let i = 1; i < p.length; i++) {
        if (Math.abs(p[i].x - p[i-1].x) + Math.abs(p[i].y - p[i-1].y) !== 1) return false;
      }
      return p[p.length - 1].x === m.goal.x && p[p.length - 1].y === m.goal.y;
    });
    return { id: m.id, valid, pathLengths: paths.map(p => p.length) };
  })
`, ctx);
assert(mapCheck.every(m => m.valid), "Every map must have continuous valid paths");
console.log("1. Maps OK:", JSON.stringify(mapCheck));

const mazeBlockTest = vm.runInContext(`
  startNewGame("labyrinth", "normal"); State.gold = 99999;
  for (let y = 0; y <= 8; y++) placeTower(6, y, "arrow");
  const blockedAttempt = canPlaceTower(6, 9);
  ({ beforeLen: State.paths[0].length, blockedOk: blockedAttempt.ok, reason: blockedAttempt.reason })
`, ctx);
assert.strictEqual(mazeBlockTest.blockedOk, false);
console.log("2. Maze anti-block OK:", JSON.stringify(mazeBlockTest));

const towerTest = vm.runInContext(`
  startNewGame("emerald", "normal"); State.gold = 99999;
  const out = [];
  for (const tid of TOWER_ORDER) {
    const free = [];
    for (let y = 0; y < GRID_ROWS && free.length < 2; y++)
      for (let x = 0; x < GRID_COLS && free.length < 2; x++)
        if (canPlaceTower(x, y).ok) free.push([x, y]);
    placeTower(free[0][0], free[0][1], tid);
    const tA = State.towers[State.towers.length - 1];
    const okA = upgradeTower(tA.id) && upgradeTower(tA.id) && upgradeTower(tA.id, "A") && sellTower(tA.id);
    placeTower(free[1][0], free[1][1], tid);
    const tB = State.towers[State.towers.length - 1];
    const okB = upgradeTower(tB.id) && upgradeTower(tB.id) && upgradeTower(tB.id, "B");
    out.push({ tid, okA, okB });
  }
  out
`, ctx);
assert(towerTest.every(r => r.okA && r.okB));
console.log("3. Towers OK:", JSON.stringify(towerTest));

console.log("All checks passed!");
