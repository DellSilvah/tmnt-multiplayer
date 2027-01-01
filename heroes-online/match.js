'use strict';
// Partida autoritativa: roda a mesma lógica de public/game.js dentro do servidor
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const codec = require('./public/net-codec');

const SOURCE = fs.readFileSync(path.join(__dirname, 'public/game.js'), 'utf8') +
  '\n;globalThis.API = { Battle, Run, Game, Input, STAGES };';
const script = new vm.Script(SOURCE);
const ACTIONS = new Set(['up', 'down', 'left', 'right', 'attack', 'jump', 'special', 'run']);

function sandbox() {   // tela falsa: o servidor calcula, mas não desenha
  const any = () => new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : (t[k] ??= any())), apply: () => any()
  });
  const element = () => ({ width: 0, height: 0, style: {}, clientWidth: 384, clientHeight: 216,
    getContext: any, addEventListener() {} });
  const context = vm.createContext({
    document: { getElementById: element, createElement: element, addEventListener() {} },
    addEventListener() {}, matchMedia: () => ({ matches: false }), requestAnimationFrame() {},
    localStorage: { getItem: () => null, setItem() {} }, navigator: {}
  });
  script.runInContext(context);
  return context.API;
}

module.exports = function createMatch({ connected, send, end, boss }) {
  const api = sandbox();
  const players = [0, 1].map(() => ({ held: new Set(), taps: new Set(), prev: new Set(), seq: 0, last: 0 }));
  let battle, ids = 0, ticks = 0, base = null, clear = 0, last = Date.now(), acc = 0, paused = false;

  const bossOnly = Object.hasOwn(api.STAGES, boss) && !!api.STAGES[boss].boss;
  function load(stage, score = 0, kills = 0, dropped = []) {
    Object.assign(api.Run, { stage, score, kills, bossOnly });
    battle = new api.Battle();
    const second = new battle.hero.constructor({ x: battle.hero.x - 40, y: 206 });
    battle.heroes.push(second);
    dropped.forEach(i => remove(i));
    clear = 0;
  }
  function remove(slot) {
    const h = battle.heroes[slot];
    Object.assign(h, { gone: true, dead: true, hp: 0, z: 0, vz: 0 });
    h.setState('dead');
  }

  const pick = (o, keys) => Object.fromEntries(keys.split(' ').map(k => [k, o[k]]));
  const anim = o => ({ an: o.animator.name, at: o.animator.time });
  const id = o => (o.id ||= ++ids);
  function snapshot() {
    const b = battle;
    return {
      ...pick(b, 'phase phaseTime progress wave score kills time'),
      stage: api.Run.stage, blasts: b.blasts, queue: b.queue ? b.queue.length : null, sparks: b.sparks, paused, over: b.over,
      shake: Math.max(0, b.shake),                   // contadores param em zero: não geram tráfego
      heroes: b.heroes.map(h => ({ ...pick(h, 'x y z vz facing state combo hp dead gone'),
        invul: Math.max(0, h.invul), charge: Math.max(0, h.charge), ...anim(h) })),
      enemies: b.enemies.map(e => ({ id: id(e), type: e === b.boss ? null : Object.keys(api.Battle.types).find(k => api.Battle.types[k] === e.d),
        ...pick(e, 'x y z facing state hp maxHp dead timer shot clock waves next spots'), flash: Math.max(0, e.flash || 0), ...anim(e) })),
      props: b.props.map(p => ({ id: id(p), ...pick(p, 'type x y on'), flash: Math.max(0, p.flash) }))
    };
  }

  function step(dt) {
    players.forEach((p, i) => {
      if (Date.now() - p.last > 1500) p.held.clear();   // sem notícias: solta os botões
      const held = new Set([...p.held, ...p.taps]);
      battle.heroes[i].input = { held, pressed: new Set([...held].filter(a => !p.prev.has(a) || p.taps.has(a))) };
      p.prev = held;
      p.taps.clear();
    });
    if (battle.phase !== 'victory') battle.update(dt);
    const lost = battle.heroes.every(h => h.dead);
    if (!lost && battle.phase !== 'victory') return;
    clear += dt;
    const next = bossOnly ? null : api.STAGES[api.Run.stage].next;
    if (!lost && next && clear > 4) {   // próxima fase, juntos
      load(next, battle.score, battle.kills, battle.heroes.flatMap((h, i) => (h.gone ? [i] : [])));
    } else if (clear > (lost ? 2 : next ? 9 : 1)) {
      battle.over = lost ? 'lost' : 'won';
      send('match:state', codec.wire(snapshot()));
      stop();
    }
  }

  load(bossOnly ? boss : 'sewer');
  const timer = setInterval(() => {
    const now = Date.now();
    acc = Math.min(0.1, acc + (now - last) / 1000);
    last = now;
    paused = !connected();                       // espera a reconexão
    while (acc >= 1 / 60 && !battle.over) {
      if (!paused) step(1 / 60);
      acc -= 1 / 60;
    }
    if (battle.over || ++ticks % 3 !== 0) return;               // cerca de 20 por segundo
    const current = codec.wire(snapshot());
    if (!base) send('match:state', current);                    // estado completo
    else send('match:delta', codec.encode(base, current));      // só as mudanças
    base = current;
  }, 1000 / 60);
  function stop() { clearInterval(timer); if (timer.done) return; timer.done = true; end(); }

  return {
    info: () => codec.wire(snapshot()),
    resync() { base = null; },                   // após reconexão, envia tudo de novo
    input(slot, data) {
      const p = players[slot];
      if (data === null) { p.held.clear(); p.seq = 0; return; }   // desconectou
      if (!data || !Array.isArray(data.held) || !Array.isArray(data.taps) || !(data.seq > p.seq || data.seq === 1)) return;
      p.last = Date.now();
      p.seq = data.seq;                           // cada comando vale uma vez só
      p.held = new Set(data.held.slice(0, 8).filter(a => ACTIONS.has(a)));
      data.taps.slice(0, 8).forEach(a => ACTIONS.has(a) && p.taps.add(a));
    },
    drop(slot) {
      remove(slot);
      if (battle.heroes.every(h => h.gone)) stop();
    }
  };
};

// fases que têm chefe (lidas do próprio jogo)
const stages = sandbox().STAGES;
module.exports.bosses = Object.keys(stages).filter(id => stages[id].boss);
