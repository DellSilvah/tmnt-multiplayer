'use strict';
// Tela da partida online: envia comandos e desenha o estado enviado pelo servidor
const Coop = (() => {
  const view = { over: null, ping: 0 };
  let socket, slot = 0, battle = null, stage = '', seq = 0, sent = '', since = 0, data = null, age = 0;
  const things = new Map();

  const put = (obj, s) => {
    const { x, y, z, an, at, id, type, ...rest } = s;
    Object.assign(obj, rest);
    obj.goal = { x, y, z };
    if (obj.x === undefined || Math.abs(obj.x - x) > 60) Object.assign(obj, obj.goal);
    if (obj.animator) { obj.animator.name = an; obj.animator.time = at; }
  };
  const mirror = (list, make) => list.map(s => {
    let o = things.get(s.id);
    if (!o) things.set(s.id, (o = make(s)));
    put(o, s);
    return o;
  });

  function receive(s) {
    if (!battle) return;
    if (s.stage !== stage) {                       // transição de fase
      stage = s.stage;
      Run.stage = stage;
      battle = new Battle();
      battle.heroes.push(new Hero({ x: 100, y: 206 }));
      things.clear();
    }
    data = s;
    age = 0;
    view.over = s.over || null;
    const { heroes, enemies, props, queue, stage: _, over, paused, ...rest } = s;
    Object.assign(battle, rest);
    battle.queue = queue === null ? null : { length: queue };
    heroes.forEach((h, i) => put(battle.heroes[i], h));
    battle.enemies = mirror(enemies, e => (e.type ? Content.enemies.create(e.type, {}) : Content.bosses.create('shadow', {})));
    enemies.forEach((e, i) => {
      const o = battle.enemies[i];
      if (o.x === 0 && o.goal) Object.assign(o, o.goal);
      if (!e.type) battle.boss = o;
    });
    battle.props = mirror(props, p => new Prop(p.type, p.x, p.y));
    battle.stage.bg.scroll = battle.progress;
  }

  return {
    view, receive,
    start(io, mySlot, first) {
      socket = io; slot = mySlot; seq = 0; sent = ''; stage = '';
      battle = true;
      Game.forceW = 384;                            // mesmo campo de visão nos dois aparelhos
      Game.resize();
      receive(first);
      Game.go('coop');
    },
    update(dt) {
      since += dt;
      age += dt;
      const held = [...Input.held].sort();
      const taps = [...Input.pressed];
      if (socket?.connected && (taps.length || String(held) !== sent || since > 0.2)) {
        socket.emit('match:input', { seq: ++seq, held, taps });
        sent = String(held);
        since = 0;
      }
      const moving = !data.paused && !view.over;
      for (const o of [...battle.heroes, ...battle.enemies]) {
        const k = Math.min(1, dt * 18);             // suaviza entre as atualizações
        if (o.goal) for (const key of ['x', 'y', 'z']) o[key] += (o.goal[key] - o[key]) * k;
        if (moving) o.animator.update(dt);
      }
      if (moving) { battle.time += dt; battle.phaseTime += dt; }
    },
    draw() {
      battle.draw();
      battle.heroes.forEach((h, i) => {
        const x = 84 + i * 100;
        Font.draw(`J${i + 1}${i === slot ? ' VOCÊ' : ''}`, x, 8, i === slot ? COLORS.yellow : COLORS.white);
        rect(ctx, x, 18, 82, 6, COLORS.ink);
        rect(ctx, x + 1, 19, h.hp * 0.8, 4, h.hp > 30 ? COLORS.green : COLORS.orange);
        if (h.dead) Font.draw(h.gone ? 'SAIU' : 'DERROTADO', x, 27, COLORS.orange);
        else { rect(ctx, x, 26, 40 * clamp(1 - h.charge / SPECIAL_COOLDOWN, 0, 1), 2, '#a54bd8');
          Font.center('V', h.y - h.z - 68, i === slot ? COLORS.yellow : '#19e8ff', 1, h.x); }
      });
      rect(ctx, 8, 8, 62, 22, COLORS.panel);
      Font.center('< SAIR', 16, COLORS.white, 1, 39);
      Font.draw(`PONTOS ${battle.score}`, 286, 8, COLORS.white);
      Font.draw(`${socket.connected ? view.ping + ' MS' : 'OFFLINE'}`, 286, 19, socket.connected ? COLORS.green : COLORS.orange);
      const s = battle.stage, boss = battle.boss, phase = battle.phase;
      Font.center(`${s.name}  ${Math.round(battle.progress / s.length * 100)}`, 38, COLORS.white);
      if (boss) {
        Font.center('GENERAL SHADOW', 50, COLORS.white);
        rect(ctx, 62, 59, 260 * boss.hp / boss.maxHp, 5, '#ff3d6e');
      }
      const banner = !socket.connected ? 'RECONECTANDO...' : data.paused ? 'AGUARDANDO AMIGO' :
        view.over === 'won' ? 'VITÓRIA!' : view.over === 'lost' ? 'GAME OVER' :
        phase === 'intro' ? 'BOSS BATTLE' : phase === 'defeated' ? 'BOSS DEFEATED' :
        phase === 'victory' || phase === 'cleared' ? 'FASE CONCLUÍDA' : age > 2 ? 'SEM RESPOSTA' : null;
      if (banner) { rect(ctx, 0, 80, W, 36, COLORS.ink); Font.center(banner, 88, COLORS.yellow, 3); }
      if (view.over) Font.center('TOQUE PARA VOLTAR À SALA', 124, COLORS.white);
      else Input.draw();
    },
    exit() {
      const finished = view.over;
      this.stop();
      Game.go(finished ? 'online' : 'menu');        // sair no meio encerra sua vaga
    },
    stop() {
      if (!Game.forceW) return;
      Game.forceW = 0;
      Game.resize();
      view.over = null;
    }
  };
})();
