'use strict';
// Cliente multiplayer: sala de espera (a sincronização da partida entra na próxima etapa)
const Lobby = (() => {
  const $ = id => document.getElementById(id);
  // Servidor multiplayer. Em testes locais ou no próprio Render, usa o mesmo endereço da página.
  const local = /^(localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
  const SERVER = local || location.hostname.endsWith('.onrender.com') ? location.origin : 'https://tmnt-multiplayer.onrender.com';
  let loading = null;
  const loadClient = () => window.io ? Promise.resolve() : (loading ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${SERVER}/socket.io/socket.io.js`;
    script.onload = resolve;
    script.onerror = () => { loading = null; script.remove(); reject(); };
    document.head.appendChild(script);
  }));
  let socket = null, seat = null, ready = false, pinger = 0;
  try { seat = JSON.parse(sessionStorage.getItem('hots-seat')); } catch (e) { /* sem armazenamento */ }

  const saveSeat = value => {
    seat = value;
    try { sessionStorage.setItem('hots-seat', JSON.stringify(value)); } catch (e) { /* ignora */ }
  };
  const message = text => { $('mp-message').textContent = text || ''; };
  const status = (text, ok) => { $('mp-status').textContent = text; $('mp-status').dataset.ok = ok; };
  const view = inRoom => { $('mp-entry').hidden = inRoom; $('mp-room').hidden = !inRoom; };

  function send(event, data, done) {
    if (!socket?.connected) return message('Ainda sem conexão. Aguarde aparecer "Conectado".');
    socket.timeout(5000).emit(event, data, (err, res) => {
      if (err) return message('O servidor não respondeu. Tente de novo.');
      if (res.error) message(res.error);
      done?.(res);
    });
  }
  const entered = res => {
    if (res.error) { saveSeat(null); view(false); return; }
    saveSeat(res);
    if (res.playing === false && Game.forceW) { Coop.stop(); return Game.go('online'); }   // partida acabou enquanto estava fora
    ready = false;
    $('mp-code').textContent = res.code;
    view(true);
  };

  function render(state) {
    const friendHere = state.players.filter(p => p?.connected).length === 2;
    $('mp-players').replaceChildren(...state.players.map((p, i) => {
      const li = document.createElement('li');
      const you = i === seat?.slot ? ' (você)' : '';
      li.textContent = `Jogador ${i + 1}${you}: ` +
        (!p ? 'aguardando…' : !p.connected ? 'reconectando…' : p.ready ? 'pronto' : 'conectado');
      return li;
    }));
    ready = !!state.players[seat?.slot]?.ready;
    $('mp-ready').textContent = ready ? 'Cancelar pronto' : 'Estou pronto';
    const select = $('mp-mode');
    if (select.options.length === 1) for (const { id, label } of bossList()) select.add(new Option(`Chefe: ${label}`, id));
    select.value = state.mode;
    select.disabled = seat?.slot !== 0;
    $('mp-start').hidden = seat?.slot !== 0;
    $('mp-start').disabled = !friendHere;
    $('mp-hint').textContent = !friendHere ? 'Envie o código para um amigo.'
      : state.players.every(p => p.ready) ? 'Dupla pronta!'
      : 'Amigo na sala.';
  }

  function connect() {
    if (socket) return socket.connect();
    socket = io(SERVER, { autoConnect: false, transports: ['websocket', 'polling'], tryAllTransports: true });
    socket.on('connect', () => {
      status('Conectado', true);
      message('');
      if (seat) send('room:rejoin', seat, entered);          // reconexão automática
    });
    socket.on('disconnect', () => status('Reconectando…', false));
    socket.on('connect_error', () => status('Sem conexão. Tentando de novo…', false));
    socket.on('room:state', render);
    socket.on('match:start', data => Coop.start(socket, seat.slot, data));
    socket.on('match:state', data => Coop.receive(data));
    socket.on('match:delta', data => Coop.delta(data));
    socket.on('room:notice', message);
    socket.on('room:replaced', () => { saveSeat(null); view(false); message('Sua sessão foi aberta em outra aba.'); });
    socket.connect();
  }

  $('mp-create').onclick = () => send('room:create', {}, entered);
  $('mp-join-form').onsubmit = e => {
    e.preventDefault();
    send('room:join', { code: $('mp-input').value.trim().toUpperCase() }, entered);
  };
  $('mp-start').onclick = () => send('match:start', {});
  $('mp-mode').onchange = e => send('room:mode', { mode: e.target.value });
  $('mp-ready').onclick = () => send('room:ready', { ready: !ready });
  $('mp-leave').onclick = () => send('room:leave', {}, () => { saveSeat(null); view(false); message(''); });
  $('mp-share').onclick = async () => {
    const url = `${location.origin}/?sala=${seat.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Heroes of the Sewer', text: `Sala ${seat.code}`, url });
      else { await navigator.clipboard.writeText(url); message('Link copiado.'); }
    } catch (e) { message(`Envie este código: ${seat.code}`); }
  };
  $('mp-back').onclick = () => Game.go('menu');

  return {
    async open() {
      $('lobby').hidden = false;
      clearInterval(pinger);
      view(false);
      message('');
      status('Conectando… pode levar até 1 minuto', false);
      try { await loadClient(); }
      catch (e) {
        status('Sem conexão com o servidor', false);
        return message('Não foi possível acessar o servidor. Volte ao menu e tente de novo.');
      }
      if ($('lobby').hidden) return;   // saiu enquanto carregava
      clearInterval(pinger);
      if (socket?.connected) {
        status('Conectado', true);
        if (seat) send('room:rejoin', seat, entered);
      } else connect();
      pinger = setInterval(() => {
        if (!socket.connected) return;
        const t = performance.now();
        socket.timeout(4000).emit('net:ping', {}, err => {   // ida e volta real até o servidor
          Coop.view.ping = err ? '--' : Math.round(performance.now() - t);
          status(`Conectado · ${Coop.view.ping} ms`, true);
        });
      }, 2000);
    },
    hide() { $('lobby').hidden = true; },
    close() {   // voltar ao menu encerra a participação na sala
      if ($('lobby').hidden && !seat) return;
      Coop.stop();
      $('lobby').hidden = true;
      clearInterval(pinger);
      if (socket?.connected && seat) socket.emit('room:leave', {}, () => {});
      saveSeat(null);
      socket?.disconnect();
    },
    invite() {   // link compartilhado (?sala=CODIGO) ou retorno após recarregar
      if (seat) return Game.go('online');
      const code = new URLSearchParams(location.search).get('sala');
      if (!code) return;
      Game.go('online');
      $('mp-input').value = code.slice(0, 6).toUpperCase();
    }
  };
})();
Lobby.invite();
