'use strict';

/* HEROES OF THE SEWER - etapa 5: duas fases, inimigos, chefe e objetos
   1 Config  2 Fonte  3 Ajustes  4 Entrada  5 Base de entidades
   6 Cenário  7 Interface  8 Cenas  9 Motor */

/* ===== 1. CONFIG ===== */
const CONFIG = { height: 216, minWidth: 384, maxWidth: 480, step: 1 / 60 };
const COLORS = { ink: '#0d0b1e', yellow: '#ffd23f', orange: '#f2602b', green: '#5cf26b', white: '#fff4e0', panel: '#2a2352' };

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
let W = CONFIG.minWidth;
const H = CONFIG.height;

const rect = (c, x, y, w, h, color) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), w, h); };

/* ===== 2. FONTE PIXEL (5x7, cada caractere = uma linha em base 32) ===== */
const GLYPHS = {
  A:'ehhvhhh', B:'uhhuhhu', C:'ehggghe', D:'uhhhhhu', E:'vgguggv', F:'vgguggg', G:'ehgnhhf', H:'hhhvhhh',
  I:'e44444e', J:'72222ic', K:'hikokih', L:'ggggggv', M:'hrllhhh', N:'hhpljhh', O:'ehhhhhe', P:'uhhuggg',
  Q:'ehhhlid', R:'uhhukih', S:'fgge11u', T:'v444444', U:'hhhhhhe', V:'hhhhha4', W:'hhhllla', X:'hha4ahh',
  Y:'hha4444', Z:'v1248gv', 0:'ehjlphe', 1:'4c4444e', 2:'eh1248v', 3:'u11e11u', 4:'26aiv22', 5:'vgu11he',
  6:'68guhhe', 7:'v124888', 8:'ehhehhe', 9:'ehhf12c', ':':'0440440', '.':'0000044', '-':'000v000',
  '/':'11248gg', '<':'248g842', '>':'8421248', '+':'044v440'
};
const MARKS = { '\u0301': [[3,-2],[2,-1]], '\u0303': [[1,-1],[2,-2],[3,-1],[4,-2]], '\u0327': [[2,7],[1,8]] };

const Font = {
  width: (text, s = 1) => (text.length * 6 - 1) * s,
  draw(text, x, y, color, s = 1, c = ctx) {
    c.fillStyle = color;
    [...text.toUpperCase()].forEach((ch, i) => {
      const [base, mark] = ch.normalize('NFD');
      const rows = GLYPHS[base];
      const ox = Math.round(x) + i * 6 * s;
      if (!rows) return;
      [...rows].forEach((row, ry) => {
        const bits = parseInt(row, 32);
        for (let rx = 0; rx < 5; rx++) {
          if (bits & (16 >> rx)) c.fillRect(ox + rx * s, y + ry * s, s, s);
        }
      });
      (MARKS[mark] || []).forEach(([mx, my]) => c.fillRect(ox + mx * s, y + my * s, s, s));
    });
  },
  center(text, y, color, s = 1, cx = W / 2) {
    this.draw(text, cx - this.width(text, s) / 2, y, color, s);
  }
};

/* ===== 3. AJUSTES (salvos no aparelho) ===== */
const Settings = {
  data: { touch: 'auto', vibration: true, scanlines: true },
  load() {
    try { Object.assign(this.data, JSON.parse(localStorage.getItem('hots-settings'))); } catch (e) { /* padrão */ }
  },
  save() {
    try { localStorage.setItem('hots-settings', JSON.stringify(this.data)); } catch (e) { /* sem armazenamento */ }
  }
};

/* ===== 4. ENTRADA (teclado, toque e mouse viram "ações") ===== */
const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  KeyJ: 'attack', KeyK: 'jump', Space: 'jump', KeyL: 'special',
  ShiftLeft: 'run', ShiftRight: 'run', KeyH: 'hurt', KeyB: 'boss', KeyN: 'neon', KeyM: 'toxic', Enter: 'confirm', Escape: 'back'
};

const Input = {
  keys: new Map(),        // código da tecla -> ação
  pointers: new Map(),    // id do dedo -> estado
  latch: new Set(),       // toques mais curtos que um quadro
  held: new Set(),
  pressed: new Set(),
  isTouch: matchMedia('(pointer: coarse)').matches,
  stick: { x: 0, y: 0 },

  layout() {
    return {
      stick: { x: 52, y: H - 48, r: 32 },
      buttons: [
        { action: 'attack',  label: 'ATK', x: W - 70, y: H - 34, r: 19, color: COLORS.orange },
        { action: 'jump',    label: 'PUL', x: W - 30, y: H - 58, r: 19, color: '#2b9ef2' },
        { action: 'special', label: 'ESP', x: W - 80, y: H - 80, r: 16, color: '#a54bd8' }
      ]
    };
  },
  showPad() { return Settings.data.touch === 'always' || this.isTouch; },

  toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  },
  buttonAt(p) {
    return this.layout().buttons.find(b => Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 5);
  },
  moveStick(p) {
    const s = this.layout().stick;
    let x = (p.x - s.x) / s.r, y = (p.y - s.y) / s.r;
    const len = Math.max(1, Math.hypot(x, y));
    this.stick = { x: x / len, y: y / len };
  },
  press(action) {
    this.latch.add(action);
    if (Settings.data.vibration && navigator.vibrate) navigator.vibrate(12);
  },

  init() {
    addEventListener('keydown', e => {
      const action = KEYS[e.code];
      if (!action || !document.getElementById('lobby').hidden) return;   // permite digitar
      e.preventDefault();
      if (!e.repeat) this.latch.add(action);
      this.keys.set(e.code, action);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));

    canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (e.pointerType === 'touch') this.isTouch = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* opcional */ }
      const p = this.toCanvas(e);
      const state = { start: p, type: 'ui' };
      if (Game.scene.usesPad && this.showPad()) {
        const b = this.buttonAt(p);
        if (b) { state.type = 'button'; state.action = b.action; this.press(b.action); }
        else if (p.x < W * 0.4 && p.y > H * 0.45) { state.type = 'stick'; this.moveStick(p); }
      }
      this.pointers.set(e.pointerId, state);
    });
    canvas.addEventListener('pointermove', e => {
      const p = this.toCanvas(e);
      const state = this.pointers.get(e.pointerId);
      if (!state) { if (e.pointerType === 'mouse') Game.scene.hover?.(p); return; }
      if (state.type === 'stick') this.moveStick(p);
      if (state.type === 'button') {
        const action = this.buttonAt(p)?.action;
        if (action && action !== state.action) this.press(action);
        state.action = action;
      }
    });
    const end = (e, cancelled) => {
      const state = this.pointers.get(e.pointerId);
      if (!state) return;
      this.pointers.delete(e.pointerId);
      if (state.type === 'stick') this.stick = { x: 0, y: 0 };
      // Toque na interface: chamado dentro do gesto (exigido para tela cheia)
      if (state.type === 'ui' && !cancelled) Game.scene.tap?.(this.toCanvas(e), state.start);
    };
    canvas.addEventListener('pointerup', e => end(e, false));
    canvas.addEventListener('pointercancel', e => end(e, true));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => this.reset());
  },
  reset() {
    this.keys.clear(); this.pointers.clear(); this.latch.clear();
    this.stick = { x: 0, y: 0 };
  },
  update() {
    const now = new Set([...this.keys.values(), ...this.latch]);
    for (const p of this.pointers.values()) if (p.action) now.add(p.action);
    const { x, y } = this.stick;
    if (x < -0.35) now.add('left');
    if (x > 0.35) now.add('right');
    if (Math.abs(x) > 0.92) now.add('run');
    if (y < -0.35) now.add('up');
    if (y > 0.35) now.add('down');
    this.pressed = new Set([...now].filter(a => !this.held.has(a) || this.latch.has(a)));
    this.held = now;
    this.latch.clear();
  },

  draw() {
    if (!this.showPad()) return;
    const { stick, buttons } = this.layout();
    const circle = (x, y, r, color, alpha) => {
      ctx.globalAlpha = alpha; ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    };
    circle(stick.x, stick.y, stick.r, COLORS.white, 0.18);
    circle(stick.x + this.stick.x * 18, stick.y + this.stick.y * 18, 14, COLORS.white, 0.65);
    for (const b of buttons) {
      circle(b.x, b.y, b.r, b.color, this.held.has(b.action) ? 1 : 0.6);
      Font.center(b.label, b.y - 3, COLORS.white, 1, b.x);
    }
  }
};

/* ===== 5. BASE PARA PERSONAGENS, INIMIGOS, CHEFES E FASES ===== */
class Animator {
  constructor(animations = {}) { this.animations = animations; this.name = null; this.time = 0; }
  play(name) { if (name !== this.name) { this.name = name; this.time = 0; } }
  update(dt) { this.time += dt; }
  get frame() {
    const a = this.animations[this.name];
    if (!a) return null;
    const i = Math.floor(this.time * a.fps);
    return a.frames[a.loop === false ? Math.min(i, a.frames.length - 1) : i % a.frames.length];
  }
}

class Entity {
  constructor({ x = 0, y = 0, hp = 100, speed = 60, animations } = {}) {
    Object.assign(this, { x, y, z: 0, hp, speed, facing: 1, dead: false });
    this.animator = new Animator(animations);
  }
  update(dt) { this.animator.update(dt); }
  draw() { /* cada subclasse desenha seu sprite (y = profundidade, z = altura do pulo) */ }
}

class Registry {
  constructor() { this.items = new Map(); }
  add(id, factory) { this.items.set(id, factory); }
  create(id, options) {
    const factory = this.items.get(id);
    if (!factory) throw new Error(`Não registrado: ${id}`);
    return factory(options);
  }
}
const Content = { characters: new Registry(), enemies: new Registry(), bosses: new Registry(), stages: new Registry() };

/* ===== 6. CENÁRIO URBANO (arte procedural em pixels) ===== */
const City = {
  layer: null,
  windows: [],
  build() {
    this.layer = document.createElement('canvas');
    this.layer.width = W; this.layer.height = H;
    const c = this.layer.getContext('2d');
    let seed = 7;
    const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
    this.windows = [];

    ['#15113a', '#221650', '#3a1c63', '#5c2670', '#8c3470', '#c34b60'].forEach((color, i) => rect(c, 0, i * 26, W, 26, color));
    for (let i = 0; i < 50; i++) rect(c, rnd(W), rnd(70), 1, 1, COLORS.white);
    // lua
    for (let y = -16; y <= 16; y++) {
      const half = Math.floor(Math.sqrt(256 - y * y));
      rect(c, W - 62 - half, 38 + y, half * 2, 1, '#ffe9a8');
    }
    rect(c, W - 70, 32, 6, 4, '#e8c97e'); rect(c, W - 58, 43, 4, 3, '#e8c97e');

    const skyline = (color, minH, varH, lit) => {
      for (let x = 0; x < W;) {
        const w = 30 + rnd(30), h = minH + rnd(varH), top = 168 - h;
        rect(c, x, top, w, h, color);
        rect(c, x, top, w, 2, '#4a3a7a');
        if (lit) {
          for (let wy = top + 7; wy < 156; wy += 11) {
            for (let wx = x + 5; wx < x + w - 6; wx += 9) {
              const on = rnd(4) === 0;
              rect(c, wx, wy, 4, 6, on ? COLORS.yellow : '#0d0b1e');
              if (on && rnd(3) === 0) this.windows.push({ x: wx, y: wy, phase: rnd(100) });
            }
          }
        }
        x += w + 2;
      }
    };
    skyline('#2b1b55', 70, 55, false);
    skyline('#191336', 35, 50, true);

    // caixa d'água
    rect(c, 26, 62, 30, 24, '#7a3b32'); rect(c, 23, 59, 36, 4, '#4d2430');
    rect(c, 29, 86, 3, 30, '#4d2430'); rect(c, 50, 86, 3, 30, '#4d2430');
    // muro de tijolos
    rect(c, 0, 156, W, 24, '#4d2430');
    for (let row = 0; row < 4; row++) {
      for (let x = -(row % 2) * 8; x < W; x += 16) rect(c, x, 156 + row * 6, 15, 5, '#8a3d3a');
    }
    // calçada, rua e bueiro
    rect(c, 0, 180, W, 8, '#6d6a85'); rect(c, 0, 188, W, 28, '#24213a');
    for (let x = 10; x < W; x += 48) rect(c, x, 206, 22, 3, '#b59a3c');
    const mx = Math.round(W / 2);
    rect(c, mx - 26, 192, 52, 10, '#0d0b1e'); rect(c, mx - 20, 194, 40, 6, '#2f8f4e');
    rect(c, mx - 12, 195, 24, 3, COLORS.green);
  },
  scroll: 0,
  draw(t) {
    const o = Math.round(this.scroll % W);
    for (const dx of [-o, W - o]) {
    ctx.save(); ctx.translate(dx, 0);
    ctx.drawImage(this.layer, 0, 0);
    for (const w of this.windows) {
      if (Math.sin(t * 0.7 + w.phase) < -0.8) rect(ctx, w.x, w.y, 4, 6, '#0d0b1e');
    }
    // vapor verde saindo do bueiro
    for (let i = 0; i < 9; i++) {
      const life = (t * 0.35 + i / 9) % 1;
      ctx.globalAlpha = (1 - life) * 0.4;
      rect(ctx, W / 2 - 3 + Math.sin(life * 6 + i) * 14, 194 - life * 34, 6, 4, COLORS.green);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    }
  }
};

/* ===== 6B. HERÓI: AXO, o axolote ninja (sprites gerados em Canvas) ===== */
const HeroArt = {
  w: 56, h: 56, ox: 24, oy: 53,   // tamanho do quadro e ponto dos pés
  P: { ink:'#120a24', skin:'#ff8fb0', skinD:'#c95a8c', gill:'#e8307a', suit:'#5b3fc4', suitD:'#33237a',
       band:'#19d3c5', belt:'#ffd23f', wrap:'#fff4e0' },
  line(c, [x0, y0], [x1, y1], size, color) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) rect(c, x0 + (x1 - x0) * i / n - size / 2, y0 + (y1 - y0) * i / n - size / 2, size, size, color);
  },
  // pose: b=balanço, l=inclinação, f/k=pés, a/r=mãos da frente/trás (relativos aos pés)
  frame(pose, P = this.P) {
    const { b = 0, l = 0, f = [7, 0], k = [-6, 0], a = [10, -20], r = [-7, -18], hurt = false } = pose;
    const c = document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    const g = c.getContext('2d');
    const at = (x, y) => [this.ox + x, this.oy + y];
    const hip = at(0, -14 + b), neck = at(l, -27 + b);
    const hx = this.ox + l * 1.4, hy = this.oy - 36 + b;
    const leg = (foot, color, boot) => {
      const end = at(foot[0], foot[1] - 2);
      const knee = [(hip[0] + end[0]) / 2 + 3, (hip[1] + end[1]) / 2];
      this.line(g, hip, knee, 6, color); this.line(g, knee, end, 5, color);
      rect(g, end[0] - 3, end[1] - 1, 8, 4, boot);
    };
    const arm = (hand, skin, dx) => {
      const sh = [neck[0] + dx, neck[1] + 3], end = at(...hand);
      const elbow = [(sh[0] + end[0]) / 2 - 2, (sh[1] + end[1]) / 2 + 3];
      this.line(g, sh, elbow, 5, skin); this.line(g, elbow, end, 4, skin);
      rect(g, end[0] - 3, end[1] - 3, 6, 6, P.wrap); rect(g, end[0], end[1] - 3, 3, 6, skin);
    };
    if (!P.noTail) {                                                 // cauda
    this.line(g, hip, at(-12, -11 + b), 6, P.skinD);
    this.line(g, at(-12, -11 + b), at(-19, -18 - b), 4, P.skinD);
    }
    leg(k, P.suitD, P.ink);
    arm(r, P.skinD, -3);
    this.line(g, hip, neck, P.torso || 12, P.suit);                             // tronco
    this.line(g, [neck[0] - 3, neck[1]], [neck[0] + 2, neck[1] + 7], 2, P.belt);
    rect(g, hip[0] - 7, hip[1] - 3, 14, 4, P.belt);
    this.line(g, [hip[0] - 4, hip[1]], [hip[0] - 9, hip[1] + 6 + b], 2, P.belt);
    leg(f, P.suit, P.belt);
    (P.head || this.axoHead).call(this, g, hx, hy, b, hurt, P);
    arm(a, P.skin, 3);
    return this.outline(c);
  },
  axoHead(g, hx, hy, b, hurt, P) {
    [[-14, -7], [-16, 0], [-13, 7]].forEach(([x, y]) => {           // brânquias
      this.line(g, [hx - 6, hy + y / 2], [hx + x, hy + y], 3, P.gill);
    });
    rect(g, hx - 8, hy - 9, 16, 18, P.skin); rect(g, hx - 10, hy - 6, 22, 13, P.skin);
    rect(g, hx - 8, hy + 6, 18, 2, P.skinD);
    rect(g, hx - 10, hy - 5, 22, 6, P.band);                         // máscara
    this.line(g, [hx - 10, hy - 3], [hx - 17, hy - 1 + b * 2], 3, P.band);
    if (hurt) { rect(g, hx + 1, hy - 2, 4, 1, P.ink); rect(g, hx + 8, hy - 2, 3, 1, P.ink); }
    else {
      rect(g, hx + 1, hy - 4, 4, 4, P.wrap); rect(g, hx + 3, hy - 3, 2, 3, P.ink);
      rect(g, hx + 8, hy - 4, 3, 4, P.wrap); rect(g, hx + 9, hy - 3, 2, 3, P.ink);
    }
    rect(g, hx + 4, hy + 3, 7, hurt ? 3 : 1, P.ink);
  },
  outline(src) {   // contorno escuro de 1 px, estilo arcade
    const shadow = document.createElement('canvas'), out = document.createElement('canvas');
    shadow.width = out.width = src.width; shadow.height = out.height = src.height;
    const s = shadow.getContext('2d'), o = out.getContext('2d');
    s.drawImage(src, 0, 0);
    s.globalCompositeOperation = 'source-in';
    rect(s, 0, 0, src.width, src.height, this.P.ink);
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, y]) => o.drawImage(shadow, x, y));
    o.drawImage(src, 0, 0);
    return out;
  },
  build() {
    const anim = (fps, poses, loop = true) => ({ fps, loop, frames: poses.map(p => this.frame(p)) });
    const cycle = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / n * Math.PI * 2));
    const R = Math.round;
    return {
      idle: anim(5, [0, 1, 2, 1].map(v => ({ b: R(v / 2), a: [11, -21 + v], r: [-8, -19 + v] }))),
      walk: anim(10, cycle(6, t => ({
        b: R(Math.abs(Math.cos(t))), l: 1,
        f: [R(Math.sin(t) * 9), -R(Math.max(0, Math.cos(t)) * 5)],
        k: [R(-Math.sin(t) * 9), -R(Math.max(0, -Math.cos(t)) * 5)],
        a: [R(6 - Math.sin(t) * 6), -18], r: [R(-4 + Math.sin(t) * 6), -18]
      }))),
      run: anim(14, cycle(6, t => ({
        b: R(Math.abs(Math.cos(t)) * 2), l: 6,
        f: [R(Math.sin(t) * 14), -R(Math.max(0, Math.cos(t)) * 9)],
        k: [R(-Math.sin(t) * 14), -R(Math.max(0, -Math.cos(t)) * 9)],
        a: [-10, -22 + R(Math.sin(t) * 2)], r: [-15, -26]   // braços para trás, corrida ninja
      }))),
      atk1: anim(18, [{ a: [6, -25] }, { l: 4, a: [25, -26], f: [11, 0] }, { l: 4, a: [25, -26], f: [11, 0] }, { a: [12, -22] }], false),
      atk2: anim(18, [{ l: -2, r: [0, -24] }, { l: 6, r: [26, -25], a: [2, -22], f: [12, 0] }, { l: 6, r: [26, -25], a: [2, -22], f: [12, 0] }, { a: [12, -22] }], false),
      atk3: anim(11, [{ l: -3, f: [10, -10] }, { l: -6, f: [25, -17], a: [-8, -30], r: [-15, -22] }, { l: -6, f: [26, -17], a: [-8, -30], r: [-15, -22] }, { l: -1, f: [12, -2] }], false),
      jump: anim(1, [                                           // subida, topo, descida
        { l: 2, f: [6, -9], k: [-8, -2], a: [9, -34], r: [-10, -30] },
        { f: [10, -10], k: [-3, -12], a: [14, -24], r: [-13, -24] },
        { l: -1, f: [7, -1], k: [-9, -6], a: [13, -30], r: [-12, -28] }
      ]),
      kick: anim(1, [{ l: -5, f: [24, -13], k: [-4, -11], a: [-9, -28], r: [-14, -22] }]),
      hurt: anim(8, [
        { l: -7, hurt: true, a: [8, -34], r: [-16, -30], f: [9, -3] },
        { l: -4, hurt: true, a: [10, -28], r: [-13, -24] }
      ], false)
    };
  }
};

const COMBO = [
  { time: 0.22, from: 0.05, to: 0.16, reach: 34, dmg: 10 },
  { time: 0.22, from: 0.05, to: 0.16, reach: 35, dmg: 12 },
  { time: 0.36, from: 0.09, to: 0.25, reach: 39, dmg: 22, heavy: true }
];
const SPECIAL = { reach: 58, dmg: 28, heavy: true, around: true };
const SPECIAL_COOLDOWN = 7;
const AIRKICK = { reach: 36, dmg: 18, heavy: true };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function drawShadow(x, y, z) {
  const w = Math.max(4, Math.round(13 - z / 6));
  ctx.globalAlpha = 0.45;
  rect(ctx, x - w, y - 2, w * 2, 4, COLORS.ink);
  rect(ctx, x - w + 3, y - 3, w * 2 - 6, 6, COLORS.ink);
  ctx.globalAlpha = 1;
}
function drawSprite(img, e, alpha = 1, lying = false) {
  const x = Math.round(e.x), y = Math.round(e.y);
  drawShadow(x, y, e.z);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y - Math.round(e.z) - (lying ? 12 : 0));
  ctx.scale(e.facing, 1);
  if (lying) { ctx.rotate(-Math.PI / 2); ctx.drawImage(img, -28, -28); }
  else ctx.drawImage(img, -HeroArt.ox, -HeroArt.oy);
  ctx.restore();
}

class Hero extends Entity {
  constructor(options) {
    Hero.art = Hero.art || HeroArt.build();
    super({ hp: 100, speed: 62, animations: Hero.art, ...options });
    Object.assign(this, { vx: 0, vz: 0, state: 'idle', running: false, clock: 0, lastTap: {},
      buffered: false, combo: 0, chain: 0, charge: 0, invul: 0, hits: new Set() });
    this.animator.play('idle');
  }
  setState(state) {
    this.state = state;
    this.animator.name = null;
    this.animator.play(state === 'airkick' ? 'kick' : state === 'attack' ? `atk${this.combo + 1}` : state === 'special' ? 'atk3' : state === 'dead' ? 'hurt' : state);
    if (state === 'attack' || state === 'airkick' || state === 'special') this.hits.clear();
  }
  startAttack() {
    this.combo = this.chain > 0 ? (this.combo + 1) % COMBO.length : 0;
    this.buffered = false;
    this.setState('attack');
  }
  get strike() {   // golpe ativo neste instante, ou null
    if (this.state === 'airkick') return AIRKICK;
    if (this.state === 'special') return SPECIAL;
    if (this.state !== 'attack') return null;
    const m = COMBO[this.combo], t = this.animator.time;
    return t >= m.from && t <= m.to ? m : null;
  }
  hurt(amount = 10, fromX = this.x + this.facing) {
    if (this.invul > 0 || this.dead) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.facing = fromX >= this.x ? 1 : -1;
    this.vx = -this.facing * 60;
    this.invul = 1.3;
    this.chain = 0;
    if (this.hp === 0) { this.dead = true; this.vz = 130; this.setState('dead'); }
    else this.setState('hurt');
    return true;
  }
  update(dt) {
    const { held, pressed: hit } = this.input || Input;
    this.clock += dt;
    this.invul -= dt;
    this.chain -= dt;
    let dx = held.has('right') - held.has('left');
    let dy = held.has('down') - held.has('up');
    for (const dir of ['left', 'right']) {        // dois toques = correr
      if (!hit.has(dir)) continue;
      if (this.clock - this.lastTap[dir] < 0.3) this.running = true;
      this.lastTap[dir] = this.clock;
    }
    if (!dx) this.running = false;
    const run = dx && (this.running || held.has('run'));
    super.update(dt);
    if (hit.has('hurt')) this.hurt();
    this.charge -= dt;
    if (hit.has('special') && this.charge <= 0 && !this.dead && this.state !== 'hurt' && this.z === 0) {
      this.charge = SPECIAL_COOLDOWN;
      this.invul = Math.max(this.invul, 0.6);
      this.setState('special');
    }

    const air = this.z > 0 || this.vz > 0;
    if (this.state === 'dead') {
      if (air) this.x += this.vx * dt;
    } else if (this.state === 'hurt') {
      this.x += this.vx * dt;
      if (this.animator.time > 0.4 && !air) this.setState('idle');
    } else if (air) {
      this.x += this.vx * dt;
      this.y += dy * this.speed * 0.4 * dt;
      if (hit.has('attack') && this.state !== 'airkick') this.setState('airkick');
    } else if (this.state === 'special') {
      if (this.animator.time > 0.45) this.setState('idle');
    } else if (this.state === 'attack') {
      if (hit.has('attack')) this.buffered = true;
      if (this.animator.time >= COMBO[this.combo].time) {
        this.chain = this.combo < 2 ? 0.3 : 0;      // janela do combo
        if (this.buffered && this.chain > 0) this.startAttack(); else this.setState('idle');
      }
    } else {
      if (dx) this.facing = dx;
      const norm = dx && dy ? 0.75 : 1;
      this.vx = dx * this.speed * (run ? 2 : 1) * norm;
      this.x += this.vx * dt;
      this.y += dy * this.speed * 0.6 * norm * dt;
      const next = run ? 'run' : (dx || dy) ? 'walk' : 'idle';
      if (hit.has('jump')) { this.vz = 210; this.setState('jump'); }
      else if (hit.has('attack')) this.startAttack();
      else if (next !== this.state) this.setState(next);
    }

    if (this.z > 0 || this.vz > 0) {               // gravidade
      this.vz -= 620 * dt;
      this.z += this.vz * dt;
      if (this.z <= 0) { this.z = 0; this.vz = 0; if (this.state !== 'hurt' && !this.dead) this.setState('idle'); }
    }
    this.x = clamp(this.x, 20, W - 20);             // limites do cenário
    this.y = clamp(this.y, 184, 212);
  }
  draw() {
    const frames = this.animator.animations.jump.frames;
    const img = this.state === 'jump' ? frames[this.vz > 70 ? 0 : this.vz > -70 ? 1 : 2] : this.animator.frame;
    const blink = this.invul > 0 && !this.dead && Math.floor(this.invul * 14) % 2;
    if (this.state === 'special') {
      const r = 18 + this.animator.time * 90;
      ctx.strokeStyle = '#19d3c5'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(this.x, this.y - 18, r, r * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
      drawSprite(img, { x: this.x, y: this.y, z: 0, facing: Math.floor(this.animator.time * 14) % 2 ? -1 : 1 });
      return;
    }
    drawSprite(img, this, blink ? 0.4 : 1, this.dead && this.z === 0);
  }
}
Content.characters.add('axo', options => new Hero(options));

/* --- Inimigos: três modelos originais --- */
const eyes = (g, x, y, hurt, ink, white) => {
  if (hurt) { rect(g, x, y + 1, 7, 1, ink); return; }
  rect(g, x, y, 3, 3, white); rect(g, x + 5, y, 3, 3, white);
  rect(g, x + 2, y + 1, 1, 2, ink); rect(g, x + 7, y + 1, 1, 2, ink);
};
const ENEMIES = {
  rat: { name: 'RATAZ', hp: 36, speed: 38, dmg: 8, reach: 30, score: 100,
    style: { ink: '#120a24', skin: '#a9a4b8', skinD: '#6f6a82', suit: '#c23b3b', suitD: '#7a2233', belt: '#3a2a1c', wrap: '#d8c7a0',
      head(g, x, y, b, hurt, P) {
        rect(g, x - 11, y - 14, 9, 9, P.skinD); rect(g, x - 9, y - 12, 5, 5, '#ff9db0');
        rect(g, x - 7, y - 8, 14, 15, P.skin); rect(g, x + 7, y - 1, 7, 6, P.skin); rect(g, x + 13, y - 1, 3, 3, '#ff6f91');
        eyes(g, x - 1, y - 5, hurt, P.ink, '#ffd23f');
        rect(g, x + 8, y + 5, 2, 3, '#fff4e0');
      } } },
  frog: { name: 'COAXO', hp: 30, speed: 55, dmg: 6, reach: 30, score: 150,
    style: { ink: '#120a24', skin: '#7ccf4a', skinD: '#458a35', suit: '#2b2b3d', suitD: '#1b1b2a', belt: '#f2602b', wrap: '#c9c9d8', noTail: true, torso: 10,
      head(g, x, y, b, hurt, P) {
        [-6, -2, 2].forEach((dx, n) => rect(g, x + dx, y - 17 + n, 3, 10, '#e8307a'));
        rect(g, x - 9, y - 5, 20, 12, P.skin); rect(g, x - 5, y - 10, 16, 6, P.skin);
        eyes(g, x, y - 8, hurt, P.ink, '#fff4e0');
        rect(g, x - 2, y + 2, 14, hurt ? 4 : 1, P.ink); rect(g, x - 7, y + 4, 18, 3, '#e6f2a0');
      } } },
  bot: { name: 'SUCATÃO', hp: 70, speed: 26, dmg: 14, reach: 34, score: 250,
    style: { ink: '#120a24', skin: '#b8c4d0', skinD: '#6b7a8c', suit: '#d98a1f', suitD: '#8a5416', belt: '#33394a', wrap: '#6b7a8c', noTail: true, torso: 18,
      head(g, x, y, b, hurt, P) {
        rect(g, x - 1, y - 17, 2, 8, P.skinD); rect(g, x - 2, y - 19, 4, 4, '#ff4b4b');
        rect(g, x - 9, y - 10, 20, 18, P.skin); rect(g, x - 9, y + 4, 20, 4, P.skinD);
        rect(g, x - 3, y - 5, 14, 5, P.ink); rect(g, x + (hurt ? -1 : 4), y - 4, 6, 3, '#ff4b4b');
        [0, 4, 8].forEach(dx => rect(g, x + dx, y + 3, 2, 4, P.ink));
      } } }
};

const FACE = (extra) => function (g, x, y, b, hurt, P) {
  rect(g, x - 7, y - 8, 16, 16, P.skin); rect(g, x - 7, y + 5, 16, 3, P.skinD);
  eyes(g, x, y - 3, hurt, P.ink, '#fff4e0');
  extra(g, x, y, P);
};
Object.assign(ENEMIES, {
  punk: { name: 'STREET PUNK', hp: 34, speed: 72, dmg: 7, reach: 31, score: 180, hitRun: true,
    style: { ink: '#120a24', skin: '#e0a070', skinD: '#a8684a', suit: '#23232f', suitD: '#15151f', belt: '#19d3c5', wrap: '#c9c9d8', noTail: true, torso: 10,
      head: FACE((g, x, y) => { [-6, -2, 2, 6].forEach((d, i) => rect(g, x + d, y - 17 + i, 3, 10, '#19e8ff')); }) },
    poses: { strike: [{ l: 5, f: [23, -14], a: [-6, -28] }] } },
  brute: { name: 'IRON BRUTE', hp: 115, speed: 22, dmg: 18, reach: 38, score: 400, armor: true, wind: 0.7,
    style: { ink: '#120a24', skin: '#c98a6a', skinD: '#8a5a48', suit: '#59606e', suitD: '#383e4a', belt: '#b03030', wrap: '#9aa4b0', noTail: true, torso: 21,
      head: FACE((g, x, y) => { rect(g, x - 9, y - 11, 20, 8, '#8d97a8'); rect(g, x - 2, y + 1, 12, 7, '#8d97a8'); }) },
    poses: { windup: [{ l: -6, a: [3, -50], r: [-7, -49] }], strike: [{ l: 9, b: 3, a: [25, -8], r: [17, -9], f: [14, 0] }] } },
  cyber: { name: 'CYBER NINJA', hp: 55, speed: 58, dmg: 10, reach: 34, score: 350, thrower: true,
    style: { ink: '#120a24', skin: '#2d2f5a', skinD: '#1c1d3a', suit: '#2d2f5a', suitD: '#1c1d3a', belt: '#ff3dcf', wrap: '#19e8ff', noTail: true, torso: 10,
      head: FACE((g, x, y, P) => { rect(g, x - 7, y - 8, 16, 4, P.suitD); rect(g, x - 7, y + 1, 16, 7, P.suitD); rect(g, x - 1, y - 3, 11, 3, '#ff3dcf');
        rect(g, x - 15, y - 5, 9, 2, '#ff3dcf'); }) },
    poses: { walk: [{ l: 7, f: [13, 0], k: [-11, -3], a: [-9, -22], r: [-14, -25] }, { l: 7, f: [-9, -3], k: [11, 0], a: [-9, -23], r: [-14, -24] }],
      strike: [{ l: 8, a: [27, -22], r: [-14, -28], f: [15, 0] }] } }
});

Object.assign(ENEMIES, {
  toxic: { name: 'TOXIC MUTANT', hp: 60, speed: 42, dmg: 11, reach: 33, score: 300,
    style: { ink: '#0a1408', skin: '#9be03c', skinD: '#5a8f22', suit: '#4a5230', suitD: '#2e331e', belt: '#d8ff4a', wrap: '#9be03c', noTail: true, torso: 13,
      head: FACE((g, x, y) => { rect(g, x - 11, y - 12, 7, 7, '#d8ff4a'); rect(g, x + 4, y - 11, 5, 4, '#d8ff4a'); rect(g, x, y + 4, 9, 2, '#0a1408'); }) },
    poses: { strike: [{ l: 9, a: [27, -17], r: [19, -30], f: [13, 0] }] } },
  wbrute: { name: 'WASTE BRUTE', hp: 160, speed: 20, dmg: 20, reach: 40, score: 600, armor: true, wind: 0.75,
    style: { ink: '#0a1408', skin: '#a8b86a', skinD: '#6d7a40', suit: '#b89a1f', suitD: '#776212', belt: '#222', wrap: '#444a3a', noTail: true, torso: 23,
      head: FACE((g, x, y) => { rect(g, x - 10, y - 12, 21, 7, '#e0c020'); rect(g, x - 1, y + 2, 11, 7, '#444a3a'); rect(g, x + 2, y + 4, 4, 3, '#5cf26b'); }) },
    poses: { windup: [{ l: -7, a: [-2, -51], r: [-12, -48] }], strike: [{ l: 10, b: 4, a: [28, -9], r: [19, -8], f: [15, 0] }] } },
  acid: { name: 'ACID NINJA', hp: 58, speed: 68, dmg: 10, reach: 33, score: 500, thrower: true, dodge: true, hitRun: true, shot: ['#b6ff2a', '#3fbf3f'],
    style: { ink: '#0a1408', skin: '#16301f', skinD: '#0d1f14', suit: '#16301f', suitD: '#0d1f14', belt: '#b6ff2a', wrap: '#b6ff2a', noTail: true, torso: 10,
      head: FACE((g, x, y, P) => { rect(g, x - 7, y - 8, 16, 4, P.suitD); rect(g, x - 7, y + 1, 16, 7, '#3fbf3f'); rect(g, x - 16, y - 6, 10, 2, '#b6ff2a'); }) },
    poses: { strike: [{ l: 6, a: [27, -31], r: [-15, -20], f: [14, 0] }] } }
});

const EnemyArt = {
  cache: {},
  get(type) {
    if (this.cache[type]) return this.cache[type];
    const style = ENEMIES[type].style;
    const anim = (fps, poses, loop = true) => ({ fps, loop, frames: poses.map(p => HeroArt.frame(p, style)) });
    return (this.cache[type] = {
      idle: anim(3, [{}, { b: 1 }]),
      walk: anim(8, [{ f: [9, 0], k: [-8, 0] }, { b: 1, f: [1, -5], k: [-1, 0] }, { f: [-8, 0], k: [9, 0] }, { b: 1, f: [-1, 0], k: [1, -5] }]),
      windup: anim(1, [{ l: -4, a: [-10, -29], r: [8, -23] }]),
      strike: anim(1, [{ l: 6, a: [25, -25], r: [-11, -20], f: [13, 0] }]),
      hurt: anim(1, [{ l: -7, hurt: true, a: [6, -33], r: [-16, -29], f: [9, -3] }]),
      ...Object.fromEntries(Object.entries(ENEMIES[type].poses || {}).map(([k, v]) => [k, anim(8, v)]))
    });
  }
};

class Enemy extends Entity {
  constructor(type, options) {
    const d = ENEMIES[type];
    super({ hp: d.hp, speed: d.speed, animations: EnemyArt.get(type), ...options });
    Object.assign(this, { d, maxHp: d.hp, state: 'walk', timer: 0, cooldown: 0.8, vx: 0, vz: 0,
      entering: true, attacker: false, slot: 0, remove: false });
    this.animator.play('walk');
  }
  setState(state, anim = state) { this.state = state; this.timer = 0; this.animator.play(anim); }
  hurt(move, dir) {
    if (this.d.dodge && !move.heavy && this.state === 'walk' && Math.random() < 0.4) {   // esquiva
      this.vx = dir * 140; this.vz = 100; this.setState('retreat', 'walk'); return false;
    }
    this.hp -= move.dmg;
    this.flash = 0.1;
    if (this.d.armor && !move.heavy && this.hp > 0) return;   // armadura: só golpe forte interrompe
    this.facing = -dir;
    this.vx = dir * (move.heavy ? 130 : 45);
    this.animator.name = null;
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.vz = 150; this.setState('dead', 'hurt'); }
    else { if (move.heavy) this.vz = 110; this.setState('hurt'); }
  }
  update(dt, hero, heroes = [hero]) {
    super.update(dt);
    this.timer += dt;
    this.cooldown -= dt;
    this.flash -= dt;
    const q = this.shot;                       // lâmina de energia: pule para desviar
    if (q) {
      q.x += q.dir * 150 * dt;
      const hitHero = heroes.some(h => Math.abs(q.x - h.x) < 9 && Math.abs(q.y - h.y) < 10 && h.z < 14 && h.hurt(9, q.x - q.dir));
      if (hitHero || q.x < -20 || q.x > W + 20) this.shot = null;
    }
    if (this.z > 0 || this.vz > 0) {
      this.vz -= 620 * dt;
      this.z = Math.max(0, this.z + this.vz * dt);
      if (this.z === 0) this.vz = 0;
    }
    const gapX = hero.x - this.x, gapY = hero.y - this.y;

    if (this.state === 'dead' || this.state === 'hurt') {
      this.x += this.vx * dt;
      this.vx *= Math.pow(0.03, dt);
      if (this.dead) this.remove = this.timer > 1.3;
      else if (this.timer > 0.38 && this.z === 0) {
        this.cooldown = Math.max(this.cooldown, 0.4);
        if (Math.random() < 0.35) this.setState('retreat', 'walk'); else this.setState('walk');
      }
    } else if (this.state === 'attack') {          // aviso, golpe, recuperação
      const w = this.d.wind || 0.4;
      this.animator.play(this.timer > w && this.timer < w + 0.15 ? 'strike' : this.timer <= w ? 'windup' : 'idle');
      if (!this.struck && this.timer > w) {
        this.struck = true;
        const front = gapX * this.facing;
        if (this.ranged) this.shot = { x: this.x + this.facing * 16, y: this.y, dir: this.facing };
        else if (front > -6 && front < this.d.reach && Math.abs(gapY) < 10 && hero.z < 24) hero.hurt(this.d.dmg, this.x);
      }
      if (this.timer > w + 0.35) { this.cooldown = 1 + Math.random(); this.setState(this.d.hitRun ? 'retreat' : 'walk', 'walk'); }
    } else if (hero.dead) {
      this.animator.play('idle');
    } else if (this.state === 'retreat' && this.z > 0) {
      this.x += this.vx * dt;
    } else {
      this.facing = gapX >= 0 ? 1 : -1;
      const retreating = this.state === 'retreat';
      const side = -this.facing;
      const dist = retreating ? 75 : this.attacker ? this.d.reach - 7 : 80 + this.slot * 8;
      const tx = hero.x + side * dist;
      const ty = this.attacker ? hero.y : 186 + (this.slot % 3) * 12;
      const mx = tx - this.x, my = ty - this.y, len = Math.hypot(mx, my);
      if (len > 2) {
        this.x += mx / len * this.speed * dt;
        this.y += my / len * this.speed * 0.8 * dt;
      }
      this.animator.play(len > 2 ? 'walk' : 'idle');
      if (retreating && this.timer > 0.7) this.setState('walk');
      else if (!retreating && !this.entering && this.cooldown <= 0 && Math.abs(gapY) < 7 &&
               ((this.attacker && Math.abs(gapX) < this.d.reach) || (this.d.thrower && !this.shot && Math.abs(gapX) > 60 && Math.abs(gapX) < 170))) {
        this.ranged = Math.abs(gapX) >= this.d.reach;
        this.struck = false;
        this.setState('attack', 'windup');
      }
    }
    if (this.x > 20 && this.x < W - 20) this.entering = false;
    this.x = this.entering ? clamp(this.x, -30, W + 30) : clamp(this.x, 14, W - 14);
    this.y = clamp(this.y, 184, 212);
  }
  draw() {
    const fading = this.dead && this.timer > 0.7 && Math.floor(this.timer * 14) % 2;
    if (this.shot) {
      const q = this.shot, n = Math.floor(this.timer * 20) % 2 * 3;
      rect(ctx, q.x - 7 + n, q.y - 27, 14 - n * 2, 3, this.d.shot?.[0] || '#19e8ff'); rect(ctx, q.x - 2, q.y - 32 + n, 3, 13 - n * 2, this.d.shot?.[1] || '#ff3dcf');
    }
    drawSprite(this.animator.frame, this, fading ? 0.2 : this.flash > 0 ? 0.55 : 1, this.dead && this.z === 0);
    if (this.dead) return;
    const x = Math.round(this.x), y = Math.round(this.y - this.z) - 58;
    rect(ctx, x - 13, y, 26, 5, COLORS.ink);
    rect(ctx, x - 12, y + 1, 24 * this.hp / this.maxHp, 3, COLORS.orange);
    if (this.state === 'attack' && this.timer < 0.4) Font.center('!', y - 10, COLORS.yellow, 1, x);
  }
}
Object.keys(ENEMIES).forEach(type => Content.enemies.add(type, options => new Enemy(type, options)));

/* ===== 6C. CHEFE: GENERAL SHADOW ===== */
const BossArt = {
  P: { ink: '#0a0514', armor: '#3b3a5c', dark: '#23223c', light: '#8a88b8', cape: '#8e1f3f', core: '#ff3d6e', gold: '#e0b040' },
  frame({ b = 0, l = 0, f = [13, 0], k = [-12, 0], a = [21, -32], r = [-20, -30], glow = false }) {
    const c = document.createElement('canvas');
    c.width = 112; c.height = 112;
    const g = c.getContext('2d'), P = this.P, line = HeroArt.line;
    const at = (x, y) => [52 + x, 104 + y];
    const hip = at(0, -26 + b), neck = at(l, -52 + b), [nx, ny] = neck;
    const limb = (from, to, size, color, bend) => {
      const mid = [(from[0] + to[0]) / 2 + bend, (from[1] + to[1]) / 2];
      line(g, from, mid, size, color); line(g, mid, to, size - 1, color);
      rect(g, mid[0] - 4, mid[1] - 4, 8, 8, P.light);
    };
    const leg = (foot, color) => {
      const end = at(foot[0], foot[1] - 5);
      limb(hip, end, 11, color, 5);
      rect(g, end[0] - 7, end[1] - 2, 18, 8, P.dark); rect(g, end[0] - 7, end[1] - 2, 18, 2, P.gold);
    };
    const arm = (hand, color, dx) => {
      const end = at(...hand);
      limb([nx + dx, ny + 6], end, 10, color, -4);
      rect(g, end[0] - 7, end[1] - 7, 15, 14, P.dark); rect(g, end[0] + 4, end[1] - 6, 4, 12, P.light);
      rect(g, end[0] - 7, end[1] - 7, 4, 14, glow ? P.core : P.gold);
    };
    line(g, [nx - 8, ny + 2], at(-24, -14 - b), 14, P.cape);
    leg(k, P.dark);
    arm(r, P.dark, -9);
    line(g, hip, neck, 22, P.armor);
    rect(g, nx - 13, ny, 28, 14, P.armor); rect(g, nx - 13, ny, 28, 3, P.light);
    rect(g, nx - 1, ny + 5, 10, 10, P.ink); rect(g, nx + 1, ny + 7, 6, 6, glow ? '#ffffff' : P.core);
    rect(g, hip[0] - 12, hip[1] - 4, 25, 7, P.gold);
    leg(f, P.armor);
    rect(g, nx - 7, ny - 19, 18, 19, P.armor); rect(g, nx - 7, ny - 19, 18, 3, P.light);
    rect(g, nx - 2, ny - 12, 15, 5, P.ink); rect(g, nx + 3, ny - 11, 10, 3, P.core);
    [0, 4, 8].forEach(x => rect(g, nx + x, ny - 4, 2, 3, P.light));
    for (let i = 0; i < 4; i++) {   // chifres do elmo
      rect(g, nx - 10 - i * 2, ny - 19 - i * 3, 5, 4, P.gold); rect(g, nx + 9 + i * 2, ny - 19 - i * 3, 5, 4, P.gold);
    }
    for (const x of [-22, 8]) {     // ombreiras
      rect(g, nx + x, ny - 3, 15, 12, P.light); rect(g, nx + x, ny + 6, 15, 3, P.dark); rect(g, nx + x + 5, ny - 8, 4, 5, P.gold);
    }
    arm(a, P.armor, 11);
    return HeroArt.outline(c);
  },
  build() {
    const make = (...poses) => poses.map(p => this.frame(p));
    return this.cache || (this.cache = {
      idle: make({}, { b: 1 }, { b: 2 }, { b: 1 }),
      walk: make({ f: [20, 0], k: [-16, 0] }, { b: 2, f: [3, -8] }, { f: [-14, 0], k: [18, 0] }, { b: 2, k: [1, -8] }),
      punchWind: make({ l: -6, a: [-14, -46], r: [14, -36] }),
      punch: make({ l: 9, a: [46, -40], r: [-24, -30], f: [22, 0] }),
      heavyWind: make({ l: -7, a: [6, -86], r: [-10, -84] }, { l: -8, a: [4, -88], r: [-12, -86], glow: true }),
      heavy: make({ l: 12, b: 6, a: [40, -8], r: [28, -10], f: [24, 0] }),
      chargeWind: make({ l: 8, b: 7, a: [-18, -30], r: [-30, -36] }, { l: 8, b: 9, a: [-18, -28], r: [-30, -34], glow: true }),
      charge: make({ l: 18, a: [34, -44], r: [-32, -40], f: [26, -6], k: [-22, 0], glow: true }, { l: 18, a: [34, -44], r: [-32, -40], f: [-10, 0], k: [22, -8], glow: true }),
      specialWind: make({ a: [30, -70], r: [-30, -70] }, { b: 1, a: [32, -74], r: [-32, -74], glow: true }),
      special: make({ b: 10, l: 8, a: [30, -6], r: [-22, -8], f: [22, 0], k: [-20, 0], glow: true }),
      hurt: make({ l: -11, a: [8, -54], r: [-30, -48], f: [18, -4] })
    });
  }
};
const MOVES = {   // aviso, fim do golpe, fim da ação (segundos)
  punch:   { wind: 0.45, end: 0.6,  total: 0.85, reach: 48, depth: 13, dmg: 12 },
  heavy:   { wind: 0.8,  end: 0.95, total: 1.4,  reach: 66, depth: 17, dmg: 22 },
  charge:  { wind: 0.6,  end: 1.2,  total: 1.5,  reach: 32, depth: 13, dmg: 18 },
  special: { wind: 0.9,  end: 1.0,  total: 1.6, ranged: true }
};

class Boss extends Entity {
  constructor(options) {
    super({ hp: 420, speed: 34, ...options });
    Object.assign(this, { maxHp: 420, art: BossArt.build(), state: 'enter', timer: 0, clock: 0, z: 0, vz: 0, step: 0,
      title: 'GENERAL SHADOW', moves: MOVES, pause: 1, stagger: 0,
      lists: [['punch', 'heavy', 'charge', 'punch', 'special'], ['charge', 'punch', 'special', 'heavy', 'charge', 'special']], flash: 0, waves: [], pad: 16, remove: false, d: { score: 5000 } });
    this.facing = -1;
  }
  get enraged() { return this.hp <= this.maxHp / 2; }
  go(state) { this.state = state; this.timer = 0; this.done = false; }
  hurt(move) {
    this.hp = Math.max(0, this.hp - move.dmg);
    this.flash = 0.12;
    if (this.hp === 0) { this.dead = true; this.waves = []; this.go('dead'); }
    else if (move.heavy && this.stagger <= 0 && !this.moves[this.state]) { this.stagger = 2.5; this.go('hurt'); }
  }
  update(dt, hero, heroes = [hero]) {
    const rage = this.enraged && !this.dead ? 1.4 : 1;
    this.clock += dt; this.stagger -= dt; this.flash -= dt;
    this.timer += dt * (this.moves[this.state] ? rage : 1);
    const gapX = hero.x - this.x, gapY = hero.y - this.y;
    const walk = speed => {
      this.x += Math.sign(gapX) * speed * dt;
      this.y += Math.sign(gapY) * Math.min(Math.abs(gapY), speed * 0.6 * dt);
    };
    const strike = m => {
      if (this.done) return;
      const front = gapX * this.facing;
      if (front > -12 && front < m.reach && Math.abs(gapY) < m.depth && hero.z < 30) this.done = hero.hurt(m.dmg, this.x);
    };
    for (const w of this.waves) {      // ondas rasteiras: pule para desviar
      w.x += w.dir * 130 * dt;
      for (const h of heroes) if (Math.abs(w.x - h.x) < 10 && Math.abs(w.y - h.y) < 10 && h.z < 14) h.hurt(14, w.x - w.dir);
    }
    this.waves = this.waves.filter(w => w.x > -20 && w.x < W + 20);

    if (this.state === 'enter') {
      this.x -= 60 * dt;
      if (this.x <= W - 80) this.go('wait');
    } else if (this.state === 'hurt') {
      if (this.timer > 0.4) this.go('wait');
    } else if (this.state === 'wait') {     // janela de contra-ataque
      if (this.timer > this.pause && !hero.dead) {
        const list = this.lists[this.enraged ? 1 : 0];
        this.next = list[this.step++ % list.length];
        this.go('chase');
      }
    } else if (this.state === 'chase') {
      this.facing = gapX >= 0 ? 1 : -1;
      const m = this.moves[this.next];
      const ready = m.ranged || (this.next === 'charge' ? Math.abs(gapY) < 6 : Math.abs(gapX) < m.reach - 10 && Math.abs(gapY) < 8);
      if (ready) this.go(this.next);
      else if (this.timer > 2.5) { this.next = 'charge'; this.go('charge'); }
      else walk(this.speed * rage);
    } else if (this.moves[this.state]) {
      const name = this.state, m = this.moves[name];
      if (this.timer >= m.wind && this.timer < m.end) {
        if (name === 'charge') { this.x += this.facing * 250 * rage * dt; strike(m); }
        else if (!m.ranged) strike(m);
        else if (!this.done) { this.done = true; this.cast(name); }
      }
      if (this.timer >= m.total) { this.pause = this.enraged ? 0.8 : 1.2; this.go('wait'); }
    }
    if (this.state !== 'enter') this.x = clamp(this.x, 30, W - 30);
    this.y = clamp(this.y, 186, 212);
  }
  cast() {
          const lanes = this.enraged ? [this.y, this.y < 198 ? this.y + 16 : this.y - 16] : [this.y];
          for (const y of lanes) for (const dir of [-1, 1]) this.waves.push({ x: this.x + dir * 24, y, dir });
  }
  draw() {
    const A = this.art, s = this.state, m = this.moves[s];
    let set = A[s] || A.idle;
    if (s === 'enter' || s === 'chase') set = A.walk;
    if (s === 'dead') set = A.hurt;
    if (m) set = this.timer < m.wind ? A[s + 'Wind'] : this.timer < m.end || s !== 'charge' ? A[s] : A.idle;
    const img = set[Math.floor(this.clock * (s === 'charge' ? 14 : 6)) % set.length];
    const x = Math.round(this.x), y = Math.round(this.y);
    for (const w of this.waves) {
      for (let i = 0; i < 4; i++) rect(ctx, w.x - w.dir * i * 6 - 3, w.y - 14 + i * 3 + Math.sin(this.clock * 30 + i) * 2, 6, 14 - i * 3, i ? '#a54bd8' : '#ff3d6e');
    }
    drawShadow(x, y, -60);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(this.facing, 1);
    if (s === 'dead' && this.timer > 0.8) { ctx.translate(0, -18); ctx.rotate(-Math.PI / 2); ctx.drawImage(img, -52, -66); }
    else {
      ctx.globalAlpha = this.flash > 0 || (s === 'dead' && Math.floor(this.timer * 16) % 2) ? 0.45 : 1;
      ctx.drawImage(img, -52, -104);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    if (s === 'dead') {
      for (let i = 0; i < 4; i++) {   // explosões (quantidade fixa, sem criar objetos)
        const k = (this.timer * 3 + i / 4) % 1;
        rect(ctx, x + Math.sin(i * 9) * 26 - k * 6, y - 40 + Math.cos(i * 7) * 24 - k * 6, k * 12, k * 12, k < 0.5 ? COLORS.yellow : COLORS.orange);
      }
    } else if (m && this.timer < m.wind) Font.center('!', y - 100, this.enraged ? '#ff3d6e' : COLORS.yellow, 2, x);
  }
}
Content.bosses.add('shadow', options => new Boss(options));

/* --- Segundo chefe: CYBER OVERLORD --- */
const OverArt = (rage) => ({
  cache: null,
  P: rage ? { ink: '#0a0514', metal: '#6a2338', dark: '#3a1020', light: '#d86070', glow: '#ff3030', core: '#ffd23f' }
          : { ink: '#0a0514', metal: '#3d5a78', dark: '#1e2f48', light: '#a8c4e0', glow: '#19e8ff', core: '#ff3dcf' },
  frame({ b = 0, l = 0, f = [13, 0], k = [-12, 0], a = [21, -32], r = [-20, -30], glow = false }) {
    const c = document.createElement('canvas');
    c.width = c.height = 112;
    const g = c.getContext('2d'), P = this.P, line = HeroArt.line;
    const at = (x, y) => [52 + x, 104 + y];
    const hip = at(0, -28 + b), neck = at(l, -56 + b), [nx, ny] = neck;
    const limb = (from, to, size, color) => {
      const mid = [(from[0] + to[0]) / 2 + 2, (from[1] + to[1]) / 2 + 2];
      line(g, from, mid, size - 4, P.light); line(g, mid, to, size, color);
      rect(g, mid[0] - 3, mid[1] - 3, 6, 6, P.glow);
    };
    const leg = (foot, color) => {
      const end = at(foot[0], foot[1] - 6);
      limb(hip, end, 13, color);
      rect(g, end[0] - 9, end[1] - 1, 21, 8, P.dark); rect(g, end[0] - 9, end[1] + 4, 21, 2, P.glow);
    };
    const arm = (hand, color, dx) => {
      const end = at(...hand);
      limb([nx + dx, ny + 6], end, 12, color);
      rect(g, end[0] - 9, end[1] - 9, 19, 18, P.dark); rect(g, end[0] + 5, end[1] - 7, 5, 14, P.light);
      rect(g, end[0] - 6, end[1] - 2, 10, 4, glow ? '#ffffff' : P.glow);
    };
    leg(k, P.dark); arm(r, P.dark, -12);
    line(g, hip, neck, 14, P.dark);
    rect(g, nx - 18, ny - 2, 38, 20, P.metal); rect(g, nx - 18, ny - 2, 38, 3, P.light);
    rect(g, nx - 5, ny + 3, 13, 13, P.ink); rect(g, nx - 3, ny + 5, 9, 9, glow ? '#ffffff' : P.core);
    rect(g, hip[0] - 11, hip[1] - 5, 23, 9, P.metal);
    leg(f, P.metal);
    rect(g, nx - 9, ny - 18, 22, 16, P.metal); rect(g, nx - 9, ny - 18, 22, 3, P.light);
    rect(g, nx - 4, ny - 12, 18, 6, P.ink); rect(g, nx - 1, ny - 11, 5, 4, P.glow); rect(g, nx + 7, ny - 11, 5, 4, P.glow);
    rect(g, nx - 2, ny - 26, 4, 8, P.light); rect(g, nx - 3, ny - 28, 6, 4, P.glow);
    for (const x of [-27, 14]) {
      rect(g, nx + x, ny - 8, 16, 15, P.metal); rect(g, nx + x + 3, ny - 5, 10, 3, P.glow);
      if (rage) for (let i = 0; i < 3; i++) rect(g, nx + x + i * 6, ny - 15 - i % 2 * 4, 4, 9 + i % 2 * 4, P.core);
    }
    arm(a, P.metal, 14);
    return HeroArt.outline(c);
  },
  build() {
    const s = BossArt.build.call(this);   // mesmas poses, corpo e cores próprios
    return Object.assign(s, { beamWind: s.specialWind, beam: s.punch, blastWind: s.heavyWind, blast: s.special,
      volleyWind: s.specialWind, volley: s.special, rainWind: s.heavyWind, rain: s.heavyWind });
  }
});
const OVER_MOVES = {
  punch:  { wind: 0.65, end: 0.8,  total: 1.2, reach: 56, depth: 15, dmg: 20 },
  charge: { wind: 0.7,  end: 1.3,  total: 1.7, reach: 34, depth: 13, dmg: 18 },
  beam:   { wind: 1.0,  end: 1.45, total: 2.0, ranged: true },
  blast:  { wind: 1.1,  end: 1.3,  total: 2.0, ranged: true },
  volley: { wind: 0.8,  end: 0.9,  total: 1.6, ranged: true },
  rain:   { wind: 1.2,  end: 1.4,  total: 2.0, ranged: true }
};

class Overlord extends Boss {
  constructor(options) {
    super(options);
    Overlord.sets = Overlord.sets || [OverArt(false).build(), OverArt(true).build()];
    Object.assign(this, { title: 'CYBER OVERLORD', hp: 650, maxHp: 650, speed: 30, moves: OVER_MOVES, art: Overlord.sets[0],
      lists: [['punch', 'beam', 'charge', 'blast', 'volley'], ['rain', 'charge', 'beam', 'blast', 'punch', 'volley', 'rain']],
      spots: [], d: { score: 10000 } });
  }
  update(dt, hero, heroes = [hero]) {
    const alive = heroes.filter(h => !h.dead);
    if (this.state === 'rain' && !this.spots.length) this.spots = alive.map(h => ({ x: h.x, y: h.y }));   // marca o chão
    if (this.state !== 'rain') this.spots = [];
    super.update(dt, hero, heroes);
    const m = this.moves[this.state];
    if (!m || this.timer < m.wind || this.timer >= m.end) return;
    for (const h of alive) {               // áreas de perigo (hurt já impede dano repetido)
      const dx = h.x - this.x, dy = Math.abs(h.y - this.y);
      const hit = this.state === 'beam' ? dx * this.facing > 0 && dy < 9 && h.z < 30
        : this.state === 'blast' ? Math.hypot(dx / 78, dy / 24) < 1 && h.z < 24
        : this.state === 'rain' && h.z < 30 && this.spots.some(p => Math.abs(h.x - p.x) < 18 && Math.abs(h.y - p.y) < 8);
      if (hit) h.hurt(this.state === 'rain' ? 16 : 18, this.x);
    }
  }
  cast(name) {
    if (name !== 'volley') return;
    const lanes = this.enraged ? [this.y, this.y < 198 ? this.y + 18 : this.y - 18] : [this.y];
    lanes.forEach((y, i) => { for (const dir of [-1, 1]) this.waves.push({ x: this.x + dir * (26 - i * 50), y, dir }); });
  }
  draw() {
    this.art = Overlord.sets[this.enraged ? 1 : 0];
    const m = this.moves[this.state], on = m && this.timer >= m.wind && this.timer < m.end;
    const color = this.enraged ? '#ff3030' : '#19e8ff', x = this.x, y = this.y;
    const ring = (cx, cy, rx, fill) => {
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, rx * 0.3, 0, 0, Math.PI * 2);
      ctx.strokeStyle = fill ? '#ffffff' : color; ctx.lineWidth = fill ? 4 : 2; ctx.stroke();
    };
    if (this.state === 'blast' && this.timer < m.end) ring(x, y, 78, on);
    if (this.state === 'rain' && this.timer < m.end) for (const p of this.spots) { ring(p.x, p.y, 18, on); if (on) rect(ctx, p.x - 4, 0, 8, p.y, color); }
    super.draw();
    if (this.state === 'beam' && this.timer < m.end) {
      const len = this.facing > 0 ? W - x : x;
      rect(ctx, this.facing > 0 ? x + 20 : 0, y - (on ? 38 : 31), Math.max(0, len - 20), on ? 16 : 2, color);
      if (on) rect(ctx, this.facing > 0 ? x + 20 : 0, y - 33, Math.max(0, len - 20), 6, '#ffffff');
    }
    if (!this.dead) for (let i = 0; i < (this.enraged ? 5 : this.state === 'enter' ? 8 : 2); i++) {   // faíscas
      const a = this.clock * 5 + i * 2.4;
      rect(ctx, x + Math.cos(a) * 34, y - 50 + Math.sin(a * 1.7) * 38, 2, 7, color);
    }
  }
}
Content.bosses.add('overlord', options => new Overlord(options));

/* --- Partida: surgimento, colisões, efeitos e pontuação --- */
class Battle {
  constructor() {
    this.hero = Content.characters.create('axo', { x: W / 2 - 60, y: 198 });
    this.heroes = [this.hero];
    Object.assign(this, { enemies: [], sparks: [], score: 0, kills: 0, spawned: 0, wait: 1, stop: 0, shake: 0, time: 0, phase: 'stage', progress: 0, phaseTime: 0, boss: null });
    this.stage = Content.stages.create(Run.stage);
    Object.assign(this, { score: Run.score, kills: Run.kills, wave: 0, queue: null, healed: false, blasts: [], drop: 2,
      props: this.stage.props.map(([type, x, y]) => new Prop(type, x, y)) });
    this.stage.bg.scroll = 0;
    if (Run.bossOnly) this.toArena();
  }
  setPhase(phase) { this.phase = phase; this.phaseTime = 0; }
  toArena() {   // direto ao chefe: sem ondas nem obstáculos
    const { length, waves, bg } = this.stage;
    Object.assign(this, { progress: length, wave: waves ? waves.length : 0, queue: null, props: [] });
    bg.scroll = length;
    this.setPhase('warning');
  }
  skipToBoss() {
    const w = this.stage.waves;
    if (this.stage.boss && w && this.wave === w.length - 1 && this.progress >= w[this.wave].at) {   // segundo toque: chefe
      this.wave = w.length; this.enemies = []; this.queue = null; this.setPhase('warning'); return;
    }
    const { waves, length } = this.stage;
    const target = waves ? waves[waves.length - 1].at : length;
    this.props.forEach(p => (p.x -= target - this.progress));
    this.progress = this.stage.bg.scroll = target;
    this.enemies = [];
    this.queue = null;
    if (waves) this.wave = waves.length - 1; else this.setPhase('warning');
  }
  director(dt) {
    const team = this.heroes.filter(h => !h.dead).sort((a, b) => b.x - a.x);
    const hero = team[0] || this.hero, trail = team[team.length - 1] || hero;
    this.phaseTime += dt;
    if (this.phase === 'stage') {
      const { waves, length, boss, bg } = this.stage;
      const next = waves && waves[this.wave];
      const d = this.queue ? 0 : Math.min(hero.x - W * 0.55, team.length > 1 ? trail.x - 24 : Infinity, (next ? next.at : length) - this.progress);
      if (d > 0) {                       // rolagem da fase
        this.heroes.forEach(h => (h.x -= d)); this.progress += d; bg.scroll = this.progress;
        this.enemies.forEach(e => { e.x -= d; if (e.shot) e.shot.x -= d; });
        this.props.forEach(p => (p.x -= d));
        this.blasts.forEach(b => (b.x -= d));
      }
      if (next && !this.queue && this.progress >= next.at) this.queue = [...next.list];
      if (this.queue && !this.queue.length && !this.enemies.length) { this.queue = null; this.wave++; }
      if (waves ? this.wave >= waves.length : this.progress >= length) this.setPhase(boss ? 'warning' : 'cleared');
    } else if (this.phase === 'cleared' && this.phaseTime > 2 && !hero.dead) {
      this.setPhase('victory');
    } else if (this.phase === 'warning' && !this.enemies.length && !hero.dead) {
      this.boss = Content.bosses.create(this.stage.boss, { x: W + 60, y: 198 });
      this.enemies.push(this.boss);
      if (team.length > 1) this.boss.hp = this.boss.maxHp = Math.round(this.boss.maxHp * 1.5);   // vida cooperativa
      team.forEach(h => { h.hp = Math.min(100, h.hp + 40); h.z = h.vz = 0; h.facing = 1; h.setState('idle'); });
      this.setPhase('intro');
    } else if (this.phase === 'intro' && this.phaseTime > 2.4) {
      this.setPhase('fight');
    } else if (this.phase === 'fight' && this.boss.dead) {
      team.forEach(h => { this.score += h.hp * 10; h.invul = 99; });
      this.setPhase('defeated');
    } else if (this.phase === 'defeated' && this.phaseTime > 3) {
      this.setPhase('victory');
      if (!Run.bossOnly) { Settings.data.stage1Done = true; Settings.save(); }   // não altera a campanha
    }
  }
  hazards(dt) {
    const { stage } = this, team = this.heroes.filter(h => !h.dead);
    for (const p of this.props) {
      if (p.type !== 'pipe' && p.type !== 'acid') continue;
      if (p.type === 'pipe') p.on = this.time % 3 > 2;
      else p.on = true;
      if (p.on) for (const h of team) if (Math.abs(h.x - p.x) < p.w / 2 && Math.abs(h.y - p.y) < 8 && h.z < 6) h.hurt(p.type === 'pipe' ? 10 : 6, p.x);
    }
    if (stage.final && this.wave === stage.waves.length - 1 && this.queue && !this.healed) {   // fôlego antes do final
      this.healed = true;
      team.forEach(h => (h.hp = Math.min(100, h.hp + 40)));
    }
    if (stage.final && this.wave === stage.waves.length - 1 && this.queue && team.length && (this.drop = (this.drop ?? 2) - dt) <= 0) {
      const h = team[Math.floor(Math.random() * team.length)];
      this.blasts.push({ x: h.x, y: h.y, t: -1 });
      this.drop = 2.4;
    }
    for (const b of this.blasts) {
      b.t += dt;
      if (b.done || b.t < 0) continue;
      b.done = true;
      this.shake = 0.2;
      const near = o => Math.abs(o.x - b.x) < 38 && Math.abs(o.y - b.y) < 13;
      team.forEach(h => { if (near(h) && h.z < 24) h.hurt(14, b.x); });
      for (const e of this.enemies) {
        if (e.dead || e === this.boss || !near(e)) continue;
        e.hurt({ dmg: 35, heavy: true }, e.x < b.x ? -1 : 1);
        if (e.dead) { this.score += e.d.score; this.kills++; }
      }
    }
    this.blasts = this.blasts.filter(b => b.t < 0.35);
  }
  spawn() {    if (this.stage.waves) {
      const left = this.spawned % 2 === 1;
      const e = Content.enemies.create(this.queue.shift(), { x: left ? -24 : W + 24, y: 188 + Math.random() * 22 });
      e.slot = this.spawned++;
      e.speed *= 1 + this.wave * 0.05;          // dificuldade gradual
      this.enemies.push(e);
      return;
    }
    const types = this.kills >= 4 ? ['rat', 'frog', 'bot'] : this.kills >= 2 ? ['rat', 'frog'] : ['rat'];
    // a primeira aparição de cada modelo é garantida
    const type = this.spawned === 2 ? 'frog' : this.spawned === 5 ? 'bot' : types[Math.floor(Math.random() * types.length)];
    const left = this.spawned % 2 === 1;
    this.enemies.push(Content.enemies.create(type, { x: left ? -24 : W + 24, y: 186 + Math.random() * 24 }));
    this.enemies[this.enemies.length - 1].slot = this.spawned++;
  }
  spark(x, y, big) {
    this.sparks.push({ x, y, t: 0, size: big ? 13 : 8 });
    this.stop = big ? 0.09 : 0.04;
    if (big) this.shake = 0.18;
  }
  update(dt) {
    this.time += dt;
    this.shake -= dt;
    this.sparks.forEach(p => (p.t += dt));
    this.sparks = this.sparks.filter(p => p.t < 0.18);
    const hero = this.hero;
    if (this.stop > 0) {                      // pausa de impacto sem perder comandos
      this.stop -= dt;
      this.heroes.forEach(h => { if ((h.input || Input).pressed.has('attack')) h.buffered = true; });
      return;
    }
    const alive = this.enemies.filter(e => !e.dead);
    this.wait -= dt;
    const max = this.stage.waves ? (this.wave < 2 ? 3 : 4) : Math.min(4, 1 + Math.floor(this.kills / 2));
    const pending = !this.stage.waves || (this.queue && this.queue.length);
    if (this.phase === 'stage' && pending && !hero.dead && this.wait <= 0 && alive.length < max) {
      this.spawn();
      this.wait = 1.4;
    }
    // no máximo dois atacam; os outros cercam à distância
    const team = this.heroes.filter(h => !h.dead);
    const count = new Map();                       // até dois atacantes por herói
    for (const e of alive) {
      e.target = [...team].sort((a, b) => Math.abs(a.x - e.x) - Math.abs(b.x - e.x))[0] || hero;
      count.set(e.target, (count.get(e.target) || 0) + 1);
      e.attacker = count.get(e.target) <= 2;
    }

    const hp = this.heroes.map(h => h.hp);
    if (this.phase === 'intro') { this.boss.update(dt, hero, this.heroes); this.director(dt); return; }
    this.heroes.forEach(h => h.update(dt));
    this.director(dt);
    this.enemies.forEach(e => e.update(dt, e.target || hero, this.heroes));
    this.heroes.forEach((h, i) => { if (h.hp < hp[i]) this.spark(h.x, h.y - 28, true); });

    for (let i = 0; i < alive.length; i++) {  // separação
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i], b = alive[j];
        if (Math.abs(a.x - b.x) < 24 && Math.abs(a.y - b.y) < 9) {
          const push = (a.x < b.x ? -1 : 1) * 30 * dt, lift = (a.y < b.y ? -1 : 1) * 14 * dt;
          a.x += push; b.x -= push; a.y += lift; b.y -= lift;
        }
      }
    }

    this.hazards(dt);
    for (const p of this.props) {
      p.flash -= dt;
      this.heroes.forEach(h => p.push(h));
      this.enemies.forEach(e => { if (!e.entering && !e.dead && e !== this.boss) p.push(e); });
    }
    for (const hero of this.heroes) {
    const move = hero.strike;
    if (move) {                                   // objetos destrutíveis
      for (const p of this.props) {
        const front = (p.x - hero.x) * hero.facing;
        if (!PROPS[p.type].hp || hero.hits.has(p) || (move.around ? Math.abs(front) : front) > move.reach + 6 ||
            (!move.around && front < -8) || Math.abs(p.y - hero.y) > 13) continue;
        hero.hits.add(p);
        this.spark(p.x, p.y - 14, false);
        if (p.hit(move.dmg)) { this.score += p.score; hero.hp = Math.min(100, hero.hp + (p.heal || 0)); this.spark(p.x, p.y - 12, true); if (p.boom) this.blasts.push({ x: p.x, y: p.y, t: 0 }); }
      }
      this.props = this.props.filter(p => !PROPS[p.type].hp || p.hp > 0);
    }
    if (move) {
      for (const e of this.enemies) {
        const front = (e.x - hero.x) * hero.facing;
        const pad = e.pad || 0;
        if (e.dead || hero.hits.has(e) || (move.around ? Math.abs(front) : front) > move.reach + pad || (!move.around && front < -8) ||
            Math.abs(e.y - hero.y) > (move.around ? 20 : 11) + pad / 4 || Math.abs(e.z - hero.z) > 38 + pad) continue;
        hero.hits.add(e);
        if (e.hurt(move, hero.facing) === false) continue;
        this.spark(e.x - hero.facing * 6, e.y - 26 - e.z, move.heavy);
        this.score += 10;
        if (e.dead) { this.score += e.d.score; this.kills++; }
      }
    }
    }
    this.enemies = this.enemies.filter(e => !e.remove);
  }
  draw() {
    ctx.save();
    if (this.shake > 0) ctx.translate(Math.round(Math.sin(this.time * 90) * 2), 0);
    this.stage.bg.draw(this.time);
    [...this.heroes, ...this.enemies, ...this.props].sort((a, b) => (a.y - (a.flat ? 100 : 0)) - (b.y - (b.flat ? 100 : 0))).forEach(e => e.draw());
    for (const b of this.blasts) {
      if (b.t < 0) {                                 // aviso antes de explodir
        ctx.strokeStyle = '#d8ff4a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(b.x, b.y, 34, 11, 0, 0, Math.PI * 2); ctx.stroke();
        rect(ctx, b.x - 4, b.y + b.t * 160 - 8, 8, 12, '#d8b81f');
      } else {
        const r = 10 + b.t * 90;
        [['#ff8030', 1], ['#d8ff4a', 0.6], ['#ffffff', 0.25]].forEach(([col, k]) => rect(ctx, b.x - r * k, b.y - 14 - r * k * 0.6, r * k * 2, r * k * 1.2, col));
      }
    }
    if (this.stage.final && this.wave === this.stage.waves.length - 1 && this.queue) Font.center('CONTAMINAÇÃO CRÍTICA!', 80, '#d8ff4a', 2);
    for (const p of this.sparks) {
      const r = Math.round(p.size * (0.4 + p.t * 5));
      rect(ctx, p.x - r, p.y - 1, r * 2, 3, COLORS.yellow);
      rect(ctx, p.x - 1, p.y - r, 3, r * 2, COLORS.yellow);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rect(ctx, p.x + x * r * 0.6, p.y + y * r * 0.6, 3, 3, COLORS.orange);
      rect(ctx, p.x - 3, p.y - 3, 6, 6, COLORS.white);
    }
    ctx.restore();
  }
}

/* ===== 6D. FASE 2: NEON CITY (paralaxe), OBJETOS E FASES ===== */
const NeonCity = {
  layers: [], scroll: 0,
  layer(speed, paint) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    paint(c.getContext('2d'));
    this.layers.push({ c, speed });
  },
  build() {
    this.layers = [];
    this.layer(0, c => {
      ['#070620', '#0d0a33', '#181047', '#2a1459', '#43185f'].forEach((col, i) => rect(c, 0, i * 36, W, 36, col));
      for (let i = 0; i < 40; i++) rect(c, (i * 97) % W, (i * 53) % 70, 1, 1, '#fff4e0');
    });
    this.layer(0.25, c => {
      for (let x = 0, i = 0; x < W; x += 34, i++) {
        const top = 52 + (i * 37) % 48;
        rect(c, x, top, 31, 130, '#17133f');
        for (let y = top + 6; y < 140; y += 10) rect(c, x + 5 + (y % 3) * 7, y, 3, 4, '#5a6bd8');
      }
    });
    this.layer(0.6, c => {
      const signs = [['LAMEN', '#ff3dcf'], ['ARCADE', '#19e8ff'], ['HOTEL', '#ffd23f'], ['BAR 24H', '#5cf26b']];
      signs.forEach(([text, col], i) => {
        const w = W / 4, x = i * w;
        rect(c, x + 2, 92 - (i % 2) * 16, w - 4, 90, i % 2 ? '#2c1d4e' : '#35214a');
        c.globalAlpha = 0.18; rect(c, x + 12, 98, w - 24, 23, col); rect(c, x + 16, 101, w - 32, 17, col); c.globalAlpha = 1;
        rect(c, x + 19, 103, w - 38, 13, '#0d0b1e');
        Font.draw(text, x + w / 2 - Font.width(text) / 2, 106, col, 1, c);
        rect(c, x + 10, 130, w - 20, 5, col);                       // toldo
        rect(c, x + 14, 140, w - 52, 30, '#123a5c'); rect(c, x + w - 32, 140, 18, 40, '#0d0b1e');
        rect(c, x + 16, 142, 3, 26, col);
      });
    });
    this.layer(1, c => {
      rect(c, 0, 180, W, 8, '#55527a'); rect(c, 0, 188, W, 28, '#1a1830');
      for (let x = 8; x < W; x += 48) rect(c, x, 205, 24, 2, '#ff3dcf');
      c.globalAlpha = 0.16;                                          // reflexos no asfalto
      [['#ff3dcf', 40], ['#19e8ff', 140], ['#ffd23f', 240], ['#5cf26b', 330]].forEach(([col, x]) => rect(c, x, 190, 36, 24, col));
      c.globalAlpha = 1;
      for (const x of [W * 0.3, W * 0.8]) {                          // postes
        c.globalAlpha = 0.14; rect(c, x - 14, 86, 44, 94, '#ffe9a8'); c.globalAlpha = 1;
        rect(c, x, 80, 3, 104, '#8a88b8'); rect(c, x, 80, 14, 3, '#8a88b8'); rect(c, x + 10, 83, 8, 4, '#ffe9a8');
      }
    });
  },
  paint() {
    for (const { c, speed } of this.layers) {
      const o = Math.round((this.scroll * speed) % W);
      ctx.drawImage(c, -o, 0);
      if (o) ctx.drawImage(c, W - o, 0);
    }
  },
  draw(t) {
    this.paint();
    const o = (this.scroll * 0.6) % W;                               // placa piscante
    if (Math.sin(t * 5) > -0.6) for (const x of [W - o, W * 2 - o]) Font.draw('NEON CITY', x - 100, 60, '#ff3dcf', 2);
  }
};

/* ===== FASE 3: TOXIC WASTELAND ===== */
const ToxicCity = {
  layers: [], scroll: 0, layer: NeonCity.layer,
  build() {
    this.layers = [];
    this.layer(0, c => ['#06100b', '#0b1c10', '#122c15', '#1f431a', '#365c1e'].forEach((col, i) => rect(c, 0, i * 36, W, 36, col)));
    this.layer(0.2, c => {                                       // fábricas
      for (let x = 0, i = 0; x < W; x += 64, i++) {
        const top = 88 + (i * 29) % 36;
        rect(c, x + 2, top, 56, 100, '#0f2414'); rect(c, x + 12, top - 28, 9, 30, '#0f2414'); rect(c, x + 34, top - 18, 9, 20, '#0f2414');
        rect(c, x + 12, top - 28, 9, 3, '#b6ff2a');
        for (let k = 0; k < 4; k++) rect(c, x + 8 + k * 12, top + 10, 5, 4, '#8fbf2a');
      }
    });
    this.layer(0.55, c => {                                      // prédios destruídos
      for (let x = 0, i = 0; x < W; x += 48, i++) {
        const top = 96 + (i * 41) % 44;
        rect(c, x + 3, top, 40, 80, '#1b241b');
        for (let k = 0; k < 40; k += 8) rect(c, x + 3 + k, top - ((k * 7 + i * 13) % 17), 8, 18, '#1b241b');
        for (let y = top + 8; y < 160; y += 14) { rect(c, x + 9, y, 7, 8, '#050805'); rect(c, x + 27, y, 7, 8, (y + i) % 3 ? '#050805' : '#5a7a1e'); }
      }
    });
    this.layer(1, c => {
      rect(c, 0, 166, W, 15, '#2f9e2a'); rect(c, 0, 166, W, 2, '#d8ff4a');        // rio químico
      rect(c, 0, 180, W, 8, '#4a4f3a'); rect(c, 0, 188, W, 28, '#22261c');
      for (let x = 0; x < W; x += 32) { rect(c, x + 6, 191 + (x % 3) * 7, 14, 1, '#0a0d08'); rect(c, x + 22, 180, 2, 8, '#22261c'); }
      for (let x = 30; x < W; x += 128) { rect(c, x, 128, 8, 54, '#5a6a5a'); rect(c, x - 3, 126, 14, 5, '#8a9a7a'); }
    });
  },
  draw(t) {
    NeonCity.paint.call(this);
    for (let x = 0; x < W; x += 24) rect(ctx, x + Math.sin(t * 2 + x) * 6, 171 + (x % 5), 9, 2, '#b6ff2a');
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 12; i++) {                               // fumaça dos canos e névoa
      const life = (t * 0.4 + i / 12) % 1, x = 34 + (i % 3) * 128 - ((this.scroll % 128));
      rect(ctx, x - life * 14, 122 - life * 60, 5 + life * 16, 5 + life * 10, '#a8d890');
    }
    for (let i = 0; i < 3; i++) rect(ctx, ((t * (8 + i * 5)) % (W + 160)) - 160, 110 + i * 34, 160, 14, '#7fd04a');
    ctx.globalAlpha = 0.8;
    for (let i = 0; i < 18; i++) rect(ctx, (i * 71 + t * 9) % W, 200 - ((i * 37 + t * (10 + i % 5)) % 160), 2, 2, '#d8ff4a');
    ctx.globalAlpha = 1;
  }
};

const PROPS = {
  car:    { w: 66, d: 6, h: 28, hp: 0 },
  crate:  { w: 20, d: 6, h: 20, hp: 30, score: 50, heal: 15 },
  barrel: { w: 16, d: 6, h: 22, hp: 20, score: 120 },
  toxbarrel: { w: 16, d: 6, h: 22, hp: 20, score: 150, boom: true },
  pipe: { w: 14, d: 0, h: 0, hp: 0 },
  acid: { w: 46, d: 0, h: 0, hp: 0, flat: true }
};
class Prop {
  constructor(type, x, y) { Object.assign(this, PROPS[type], { type, x, y, flash: 0 }); }
  hit(dmg) { this.hp -= dmg; this.flash = 0.1; return this.hp <= 0; }
  push(e) {                                    // colisão: passa por cima quem pula alto
    const dx = e.x - this.x, dy = e.y - this.y, w = this.w / 2 + 7;
    if (Math.abs(dx) >= w || Math.abs(dy) >= this.d || e.z >= this.h) return;
    const ny = this.y + (dy < 0 && this.y - this.d >= 184 ? -this.d : this.d);
    if (e instanceof Hero && w - Math.abs(dx) < Math.abs(ny - e.y)) e.x = this.x + (dx < 0 ? -w : w);
    else e.y = ny;
  }
  draw() {
    const x = Math.round(this.x), y = this.y, w = this.w;
    if (this.type === 'acid') {
      rect(ctx, x - 23, y - 4, 46, 9, '#3fbf2a'); rect(ctx, x - 17, y - 6, 34, 13, '#3fbf2a'); rect(ctx, x - 12, y - 2, 9, 3, '#d8ff4a'); rect(ctx, x + 7, y + 1, 5, 3, '#d8ff4a');
      return;
    }
    if (this.type === 'pipe') {
      rect(ctx, x - 5, y - 10, 10, 12, '#6a7a6a'); rect(ctx, x - 7, y - 12, 14, 4, this.on ? '#ff6030' : '#a0b090');
      if (this.on) { ctx.globalAlpha = 0.7; for (let i = 0; i < 5; i++) rect(ctx, x - 5 - i, y - 20 - i * 9, 10 + i * 2, 7, '#e0ffd0'); ctx.globalAlpha = 1; }
      return;
    }
    drawShadow(x, y, this.type === 'car' ? -130 : 0);
    ctx.globalAlpha = this.flash > 0 ? 0.5 : 1;
    if (this.type === 'car') {
      rect(ctx, x - 20, y - 30, 38, 14, '#c22f6b'); rect(ctx, x - 16, y - 27, 14, 9, '#8fe8ff'); rect(ctx, x + 2, y - 27, 12, 9, '#8fe8ff');
      rect(ctx, x - 33, y - 18, 66, 14, '#e8407f'); rect(ctx, x + 29, y - 15, 5, 5, '#ffe9a8'); rect(ctx, x - 34, y - 15, 4, 5, '#ff3030');
      for (const dx of [-24, 14]) { rect(ctx, x + dx, y - 9, 12, 11, '#0d0b1e'); rect(ctx, x + dx + 4, y - 5, 4, 4, '#8a88b8'); }
    } else if (this.type === 'crate') {
      rect(ctx, x - 10, y - 20, w, 20, '#5a3520'); rect(ctx, x - 8, y - 18, 16, 16, '#b87a3c');
      for (let i = 0; i < 16; i += 2) rect(ctx, x - 8 + i, y - 18 + i, 3, 3, '#5a3520');
    } else {
      const toxic = this.type === 'toxbarrel';
      rect(ctx, x - 8, y - 22, w, 22, toxic ? '#d8b81f' : '#2f8f4e'); rect(ctx, x - 5, y - 21, 3, 20, toxic ? '#fff080' : '#5cf26b');
      if (toxic) rect(ctx, x - 1, y - 15, 6, 6, '#0a1408');
      rect(ctx, x - 9, y - 18, 18, 3, '#33394a'); rect(ctx, x - 9, y - 7, 18, 3, '#33394a');
    }
    ctx.globalAlpha = 1;
  }
}

/* Para criar o chefe 2: registre-o em Content.bosses e informe o id em "boss". */
const STAGES = {
  sewer: { next: 'neon', number: 1, name: 'ESGOTO', bg: City, length: 1600, boss: 'shadow', waves: null, props: [] },
  neon: { next: 'wasteland', number: 2, name: 'NEON CITY', bg: NeonCity, length: 1600, boss: 'overlord',
    waves: [
      { at: 200, list: ['punk', 'punk'] },
      { at: 500, list: ['punk', 'punk', 'brute'] },
      { at: 850, list: ['cyber', 'punk', 'punk'] },
      { at: 1200, list: ['brute', 'cyber', 'punk', 'punk'] },
      { at: 1600, list: ['brute', 'cyber', 'punk', 'brute', 'cyber'] }
    ],
    // [tipo, posição na fase, profundidade]
    props: [['car', 300, 186], ['crate', 420, 204], ['barrel', 450, 188], ['crate', 700, 192], ['car', 900, 186],
      ['barrel', 1010, 206], ['crate', 1300, 200], ['barrel', 1330, 200], ['car', 1500, 186], ['crate', 1760, 190]] }
};
/* Chefe 3 futuro: registre em Content.bosses e informe o id em "boss". */
STAGES.wasteland = { number: 3, name: 'TOXIC WASTELAND', bg: ToxicCity, length: 1700, boss: null, final: true,
  waves: [
    { at: 220, list: ['toxic', 'toxic'] },
    { at: 560, list: ['toxic', 'acid', 'toxic'] },
    { at: 900, list: ['wbrute', 'toxic', 'acid'] },
    { at: 1280, list: ['acid', 'acid', 'toxic', 'wbrute'] },
    { at: 1700, list: ['toxic', 'acid', 'wbrute', 'toxic', 'acid', 'wbrute'] }
  ],
  props: [['toxbarrel', 310, 190], ['acid', 430, 204], ['pipe', 520, 188], ['toxbarrel', 730, 206], ['crate', 760, 190], ['acid', 880, 192],
    ['pipe', 1050, 200], ['toxbarrel', 1120, 188], ['acid', 1360, 208], ['crate', 1450, 190], ['toxbarrel', 1600, 204], ['pipe', 1800, 196], ['toxbarrel', 1960, 188]] };
Object.entries(STAGES).forEach(([id, stage]) => Content.stages.add(id, () => stage));
/* Fases com chefe aparecem sozinhas no menu e na sala */
const BOSS_NAMES = { shadow: 'GENERAL SHADOW', overlord: 'CYBER OVERLORD' };
const bossList = () => Object.entries(STAGES).filter(([, s]) => s.boss)
  .map(([id, s]) => ({ id, label: `FASE ${s.number}: ${BOSS_NAMES[s.boss] || s.boss}` }));
const Run = { stage: 'sewer', score: 0, kills: 0, bossOnly: false };   // o que passa de uma fase para outra

Battle.types = ENEMIES;

/* ===== 7. INTERFACE ===== */
class Menu {
  constructor(items) { this.items = items; this.focus = 0; }
  box(i) {
    if (this.layout) {
      const { top, gap, w, h, cols = 1 } = this.layout, full = cols * w + (cols - 1) * 8;
      return { x: Math.round((W - full) / 2) + (i % cols) * (w + 8), y: top + Math.floor(i / cols) * gap, w, h };
    }
    const gap = this.items.length > 3 ? 27 : 33;
    const top = this.items.length > 3 ? 62 : 120;
    const w = this.items.length > 3 ? 210 : 140;
    return { x: Math.round((W - w) / 2), y: top + i * gap, w, h: 25 };
  }
  indexAt(p) {
    return this.items.findIndex((_, i) => {
      const b = this.box(i);
      return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
    });
  }
  hover(p) { const i = this.indexAt(p); if (i >= 0) this.focus = i; }
  tap(p, start) {
    const i = this.indexAt(p);
    if (i >= 0 && i === this.indexAt(start)) { this.focus = i; this.items[i].action(); }
  }
  update() {
    const n = this.items.length, k = Input.pressed;
    if (k.has('up')) this.focus = (this.focus + n - 1) % n;
    if (k.has('down')) this.focus = (this.focus + 1) % n;
    if (k.has('confirm') || k.has('jump') || k.has('attack')) this.items[this.focus].action();
  }
  draw() {
    this.items.forEach((item, i) => {
      const b = this.box(i), on = i === this.focus;
      rect(ctx, b.x - 2, b.y - 2, b.w + 4, b.h + 4, COLORS.ink);
      rect(ctx, b.x, b.y, b.w, b.h, on ? COLORS.orange : COLORS.panel);
      rect(ctx, b.x, b.y, b.w, 2, on ? COLORS.yellow : '#514590');
      const label = typeof item.label === 'function' ? item.label() : item.label;
      Font.center(label, b.y + Math.floor((b.h - 7) / 2), COLORS.white, 1);
    });
  }
}

function toggleFullscreen() {
  const root = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    return;
  }
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!request) return;   // iPhone: use "Adicionar à Tela de Início"
  Promise.resolve(request.call(root))
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => {});
}

/* ===== 8. CENAS ===== */
function drawTitle(t) {
  const title = (text, y, color, s) => {
    Font.center(text, y + s, COLORS.ink, s, W / 2 + s);
    Font.center(text, y, color, s);
  };
  title('HEROES OF THE', 20, COLORS.yellow, 3);
  title('SEWER', 52 + Math.round(Math.sin(t * 2)), COLORS.green, 7);
}

const Scenes = {
  menu() {
    const start = stage => { Object.assign(Run, { stage, score: 0, kills: 0, bossOnly: false }); Game.go(stage === 'sewer' ? 'play' : 'transition'); };
    const menu = new Menu([
      { label: 'JOGAR SOZINHO', action: () => start('sewer') },
      { label: 'MULTIPLAYER ONLINE', action: () => Game.go('online') },
      { label: 'FASE 2', action: () => start('neon') },
      { label: 'FASE 3', action: () => start('wasteland') },
      { label: 'CHEFES', action: () => Game.go('bosses') },
      { label: 'OPÇÕES', action: () => Game.go('options') }
    ]);
    menu.layout = { top: 122, gap: 27, w: 150, h: 22, cols: 2 };
    return {
      update: () => { if (Input.pressed.has('toxic')) start('wasteland'); else if (Input.pressed.has('neon')) start('neon'); else menu.update(); },
      tap: (p, s) => menu.tap(p, s),
      hover: p => menu.hover(p),
      draw(t) {
        City.scroll = 0; City.draw(t); drawTitle(t); menu.draw();
        if (Settings.data.stage1Done) Font.center('FASE 1 CONCLUÍDA', 106, COLORS.green);
      }
    };
  },

  bosses() {
    const fight = stage => { Object.assign(Run, { stage, score: 0, kills: 0, bossOnly: true }); Game.go('play'); };
    const menu = new Menu([
      ...bossList().map(({ id, label }) => ({ label, action: () => fight(id) })),
      { label: 'VOLTAR', action: () => Game.go('menu') }
    ]);
    menu.layout = { top: 80, gap: 32, w: 250, h: 25 };
    return {
      update() { if (Input.pressed.has('back')) Game.go('menu'); else menu.update(); },
      tap: (p, s) => menu.tap(p, s),
      hover: p => menu.hover(p),
      draw(t) {
        City.scroll = 0; City.draw(t);
        ctx.globalAlpha = 0.7; rect(ctx, 0, 0, W, H, COLORS.ink); ctx.globalAlpha = 1;
        Font.center('CHEFES', 36, COLORS.yellow, 3);
        menu.draw();
      }
    };
  },

  options() {
    const d = Settings.data;
    const flip = key => () => { d[key] = !d[key]; Settings.save(); };
    const onOff = v => (v ? 'SIM' : 'NÃO');
    const menu = new Menu([
      { label: () => `CONTROLES NA TELA: ${d.touch === 'auto' ? 'AUTO' : 'SEMPRE'}`,
        action: () => { d.touch = d.touch === 'auto' ? 'always' : 'auto'; Settings.save(); } },
      { label: () => `VIBRAÇÃO: ${onOff(d.vibration)}`, action: flip('vibration') },
      { label: () => `LINHAS DE TV: ${onOff(d.scanlines)}`, action: flip('scanlines') },
      { label: 'TELA CHEIA', action: toggleFullscreen },
      { label: 'VOLTAR', action: () => Game.go('menu') }
    ]);
    return {
      update() { if (Input.pressed.has('back')) Game.go('menu'); else menu.update(); },
      tap: (p, s) => menu.tap(p, s),
      hover: p => menu.hover(p),
      draw(t) {
        City.draw(t);
        ctx.globalAlpha = 0.7; rect(ctx, 0, 0, W, H, COLORS.ink); ctx.globalAlpha = 1;
        Font.center('OPÇÕES', 28, COLORS.yellow, 3);
        menu.draw();
      }
    };
  },

  coop() {
    const v = Coop.view;
    return {
      get usesPad() { return !v.over; },
      update(dt) { Coop.update(dt); if (Input.pressed.has('back')) Coop.exit(); },
      tap(p, s) { if (v.over || (p.x < 76 && p.y < 32 && s.x < 76 && s.y < 32)) Coop.exit(); },
      draw() { Coop.draw(); }
    };
  },

  online() {   // a sala de espera é HTML (permite digitar no celular)
    return { update() {}, draw(t) { City.scroll = 0; City.draw(t); } };
  },

  transition() {
    let time = 0;
    return {
      update(dt) { if ((time += dt) > 3) Game.go('play'); },
      draw(t) {
        const next = Content.stages.create(Run.stage);
        next.bg.scroll = time * 60; next.bg.draw(t);
        rect(ctx, 0, 70, W, 66, COLORS.ink);
        Font.center(`FASE ${next.number}`, 80, COLORS.white, 2);
        Font.center(next.name, 102, Math.floor(time * 6) % 2 ? '#19e8ff' : '#d8ff4a', 3);
        const open = Math.max(0, 1 - time * 2, time * 2 - 5);           // cortina
        rect(ctx, 0, 0, W * open / 2, H, COLORS.ink); rect(ctx, W - W * open / 2, 0, W * open / 2, H, COLORS.ink);
      }
    };
  },

  // Partida
  play() {
    const back = { x: 8, y: 8, w: 62, h: 22 };
    const test = () => ({ x: W - 78, y: 8, w: 70, h: 22 });
    const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    const battle = new Battle(), hero = battle.hero, stage = battle.stage;
    const nextStage = () => { Object.assign(Run, { stage: stage.next, score: battle.score, kills: battle.kills }); Game.go('transition'); };
    const menu = new Menu([
      { label: 'REINICIAR', action: () => Game.go('play') },
      { label: 'MENU', action: () => Game.go('menu') }
    ]);
    let downTime = 0, over = false, auto = 5;
    const skip = () => ({ x: W - 78, y: 33, w: 70, h: 18 });
    const button = (r, label) => {
      rect(ctx, r.x, r.y, r.w, r.h, COLORS.panel);
      Font.center(label, r.y + 8, COLORS.white, 1, r.x + r.w / 2);
    };
    return {
      get usesPad() { return !over; },
      update(dt) {
        if (Input.pressed.has('back')) { Game.go('menu'); return; }
        if (over) {   // só Enter ou toque confirmam, para não reiniciar sem querer
          const n = menu.items.length, k = Input.pressed;
          if (k.has('up') || k.has('down')) { menu.focus = (menu.focus + (k.has('up') ? n - 1 : 1)) % n; auto = Infinity; }
          if (battle.phase === 'victory' && stage.next && !Run.bossOnly && (auto -= dt) <= 0) { nextStage(); return; }
          if (Input.pressed.has('confirm')) menu.items[menu.focus].action();
          return;
        }
        if (Input.pressed.has('boss') && battle.phase === 'stage') battle.skipToBoss();
        battle.update(dt);
        if (battle.phase === 'victory') {
          if (stage.next && !Run.bossOnly) menu.items.unshift({ label: 'PRÓXIMA FASE', action: nextStage });
          over = true; Input.reset(); return;
        }
        if (hero.dead && (downTime += dt) > 1.4) { over = true; Input.reset(); }
      },
      tap(p, s) {
        if (over) menu.tap(p, s);
        else if (inside(p, back) && inside(s, back)) Game.go('menu');
        else if (inside(p, test()) && inside(s, test())) hero.hurt();
        else if (battle.phase === 'stage' && inside(p, skip()) && inside(s, skip())) battle.skipToBoss();
      },
      hover(p) { if (over) menu.hover(p); },
      draw() {
        battle.draw();
        Font.draw('AXO', 80, 9, COLORS.yellow);
        rect(ctx, 80, 20, 102, 7, COLORS.ink);
        rect(ctx, 81, 21, hero.hp, 5, hero.hp > 30 ? COLORS.green : COLORS.orange);
        Font.draw(`PONTOS ${String(battle.score).padStart(6, '0')}`, 80, 31, COLORS.white);
        Font.draw(`K.O. ${battle.kills}`, 190, 31, COLORS.yellow);
        if (over) {
          ctx.globalAlpha = 0.75; rect(ctx, 0, 0, W, H, COLORS.ink); ctx.globalAlpha = 1;
          const won = battle.phase === 'victory';
          Font.center(won ? 'VITÓRIA!' : 'GAME OVER', 44, won ? COLORS.yellow : COLORS.orange, 5);
          if (won) Font.center(Run.bossOnly ? 'CHEFE DERROTADO' : `FASE ${stage.number} CONCLUÍDA`, 82, COLORS.green);
          if (won && stage.next && !Run.bossOnly && auto < 5.1) Font.center(`${Content.stages.create(stage.next).name} EM ${Math.ceil(auto)}`, 108, '#19e8ff');
          Font.center(`PONTOS ${battle.score}  K.O. ${battle.kills}`, 96, COLORS.white);
          menu.draw();
          return;
        }
        rect(ctx, 110, 11, 42, 5, COLORS.ink);
        rect(ctx, 111, 12, 40 * clamp(1 - hero.charge / SPECIAL_COOLDOWN, 0, 1), 3, '#a54bd8');
        const phase = battle.phase, boss = battle.boss;
        if (phase === 'stage') {
          button(skip(), !stage.boss || (stage.waves && battle.wave < stage.waves.length - 1) ? 'IR AO FIM' : 'IR AO CHEFE');
          Font.center(`FASE ${stage.number}: ${stage.name}`, 46, COLORS.white);
          rect(ctx, W / 2 - 41, 56, 82, 4, COLORS.ink);
          rect(ctx, W / 2 - 40, 57, 80 * battle.progress / stage.length, 2, COLORS.yellow);
          if (stage.waves) {
            const n = Math.min(battle.wave + 1, stage.waves.length);
            Font.center(battle.queue ? `ONDA ${n}/${stage.waves.length}` : 'SIGA >', 66, battle.queue ? COLORS.orange : COLORS.green);
          }
        } else if (phase === 'cleared') Font.center('ÁREA LIMPA!', 80, COLORS.green, 3);
        else if (phase === 'warning') Font.center('PERIGO! LIMPE A ÁREA', 52, COLORS.orange);
        else if (boss) {
          Font.center(boss.title, 44, boss.enraged ? '#ff3d6e' : COLORS.white);
          rect(ctx, W / 2 - 132, 53, 264, 9, COLORS.ink);
          rect(ctx, W / 2 - 130, 55, 260 * boss.hp / boss.maxHp, 5, boss.enraged ? '#ff3d6e' : '#a54bd8');
        }
        const banner = phase === 'intro' ? 'BOSS BATTLE' : phase === 'defeated' ? 'BOSS DEFEATED' : null;
        if (banner) {
          rect(ctx, 0, 76, W, 40, COLORS.ink);
          rect(ctx, 0, 76, W, 2, COLORS.orange); rect(ctx, 0, 114, W, 2, COLORS.orange);
          Font.center(banner, 86, Math.floor(battle.phaseTime * 6) % 2 ? COLORS.yellow : COLORS.white, 3);
          if (phase === 'intro') Font.center(boss.title, 122, '#19e8ff', 2);
          if (phase === 'defeated') Font.center(`+${boss.d.score} PONTOS`, 122, COLORS.green, 2);
        }
        button(back, '< MENU');
        button(test(), 'LEVAR DANO');
                if (!Input.showPad()) Font.center('WASD  SHIFT  J  K  L  B  ESC', 76, COLORS.white);
        Input.draw();
      }
    };
  }
};

/* ===== 9. MOTOR ===== */
const Game = {
  scene: null,
  time: 0,
  last: 0,
  acc: 0,
  go(name) {
    this.scene = Scenes[name]();
    Input.reset();
    if (typeof Lobby !== 'undefined') { if (name === 'online') Lobby.open(); else if (name === 'coop') Lobby.hide(); else Lobby.close(); }
  },

  resize() {
    const stage = document.getElementById('stage');
    const sw = stage.clientWidth, sh = stage.clientHeight;
    if (!sw || !sh) return;
    W = this.forceW || Math.round(Math.min(CONFIG.maxWidth, Math.max(CONFIG.minWidth, H * sw / sh)));
    const scale = Math.min(sw / W, sh / H);
    canvas.width = W; canvas.height = H;
    canvas.style.width = `${Math.floor(W * scale)}px`;
    canvas.style.height = `${Math.floor(H * scale)}px`;
    City.build();
    NeonCity.build();
    ToxicCity.build();
  },
  loop(now) {
    this.acc += Math.min(0.1, (now - this.last) / 1000 || 0);
    this.last = now;
    while (this.acc >= CONFIG.step) {
      Input.update();
      this.scene.update(CONFIG.step);
      this.time += CONFIG.step;
      this.acc -= CONFIG.step;
    }
    this.scene.draw(this.time);
    if (Settings.data.scanlines) {
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
    }
    requestAnimationFrame(t => this.loop(t));
  },
  start() {
    Settings.load();
    Input.init();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.go('menu');
    requestAnimationFrame(t => this.loop(t));
  }
};

Game.start();
