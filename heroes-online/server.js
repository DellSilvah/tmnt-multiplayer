'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const rooms = require('./rooms');
const createMatch = require('./match');
let running = 0;

const app = express();
app.use(express.static(path.join(__dirname, 'public')));   // só a pasta pública é servida
const server = http.createServer(app);
// Sites que podem se conectar (para mudar: variável ALLOWED_ORIGINS, separada por vírgulas)
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://frabjous-pothos-ac8d20.netlify.app')
  .split(',').map(o => o.trim().replace(/\/$/, ''));
const io = new Server(server, { maxHttpBufferSize: 2000, pingInterval: 8000, pingTimeout: 6000, cors: { origin: ORIGINS } });

// Limite de mensagens: janela fixa por chave
const hits = new Map();
function allow(key, max, ms) {
  const now = Date.now();
  let h = hits.get(key);
  if (!h || now > h.reset) hits.set(key, (h = { n: 0, reset: now + ms }));
  return ++h.n <= max;
}
setInterval(() => { for (const [k, h] of hits) if (Date.now() > h.reset) hits.delete(k); }, 60000).unref();

io.on('connection', socket => {
  const forwarded = process.env.TRUST_PROXY && socket.handshake.headers['x-forwarded-for'];
  const ip = forwarded ? forwarded.split(',').pop().trim() : socket.handshake.address;
  let seat = null;   // { room, slot }

  const broadcast = (room, notice) => {
    io.to(room.code).emit('room:state', rooms.publicState(room));
    if (notice) socket.to(room.code).emit('room:notice', notice);
  };
  const leave = () => {
    if (!seat) return;
    const { room, slot } = seat;
    seat = null;
    socket.leave(room.code);
    rooms.remove(room, slot);
    room.match?.drop(slot);
    broadcast(room, `Jogador ${slot + 1} saiu da sala.`);
  };
  const enter = (result, reply, notice) => {
    if (result.error) return reply({ error: result.error });
    const { room, slot } = result;
    seat = { room, slot };
    socket.join(room.code);
    reply({ code: room.code, slot, token: room.players[slot].token, playing: !!room.match });
    broadcast(room, notice && `Jogador ${slot + 1} ${notice}`);
  };
  // Toda entrada é validada: função de resposta, limite e tipo dos dados
  const on = (event, handler) => socket.on(event, (data, reply) => {
    if (typeof reply !== 'function') return;
    if (!allow(socket.id, 30, 5000)) return reply({ error: 'Muitas mensagens. Aguarde.' });
    handler(data && typeof data === 'object' ? data : {}, reply);
  });
  const canEnter = reply => allow(`ip:${ip}`, 20, 60000) || (reply({ error: 'Muitas tentativas. Aguarde 1 minuto.' }), false);

  on('room:create', (_, reply) => { if (canEnter(reply)) { leave(); enter(rooms.create(socket.id), reply); } });
  on('room:join', ({ code }, reply) => { if (canEnter(reply)) { leave(); enter(rooms.join(code, socket.id), reply, 'entrou na sala!'); } });
  on('room:rejoin', ({ code, token }, reply) => {
    if (!canEnter(reply)) return;
    const result = rooms.rejoin(code, token, socket.id);
    if (result.oldSocket && result.oldSocket !== socket.id) {   // evita jogador duplicado
      io.sockets.sockets.get(result.oldSocket)?.emit('room:replaced');
      io.sockets.sockets.get(result.oldSocket)?.disconnect(true);
    }
    enter(result, reply, 'reconectou.');
    if (seat?.room.match) {
      socket.emit('match:start', seat.room.match.info());
      seat.room.match.resync();
    }
  });
  on('room:ready', ({ ready }, reply) => {
    if (!seat) return reply({ error: 'Você não está em uma sala.' });
    seat.room.players[seat.slot].ready = ready === true;
    broadcast(seat.room);
    reply({});
  });
  on('room:mode', ({ mode }, reply) => {
    const room = seat?.room;
    if (!room || seat.slot !== 0) return reply({ error: 'Só o criador da sala escolhe.' });
    if (room.match) return reply({ error: 'A partida já começou.' });
    if (mode !== '' && !createMatch.bosses.includes(mode)) return reply({ error: 'Modo inválido.' });
    room.mode = mode;
    broadcast(room);
    reply({});
  });
  on('match:start', (_, reply) => {
    const room = seat?.room;
    if (!room || seat.slot !== 0) return reply({ error: 'Só o criador da sala pode iniciar.' });
    if (room.match) return reply({ error: 'A partida já começou.' });
    if (!room.players.every(p => p?.socketId)) return reply({ error: 'Aguarde o segundo jogador.' });
    if (running >= 20) return reply({ error: 'Servidor cheio. Tente mais tarde.' });
    running++;
    room.match = createMatch({
      boss: room.mode,                                // escolhido pelo líder; nunca pelo convidado
      connected: () => room.players.every(p => !p || p.socketId),
      send: (event, data) => io.to(room.code).emit(event, data),
      end: () => { running--; room.match = null; }
    });
    io.to(room.code).emit('match:start', room.match.info());
    reply({});
  });
  // Só comandos chegam do navegador; vida, dano e pontos são calculados no servidor
  socket.on('match:input', data => {
    if (seat?.room.match && allow(`in:${socket.id}`, 90, 1000)) seat.room.match.input(seat.slot, data);
  });
  on('room:leave', (_, reply) => { leave(); reply({}); });
  on('net:ping', (_, reply) => reply({}));

  socket.on('disconnect', () => {
    if (!seat) return;
    const { room, slot } = seat;
    if (room.players[slot]?.socketId !== socket.id) return;     // já substituído
    room.match?.input(slot, null);
    rooms.disconnect(room, slot, () => { room.match?.drop(slot); broadcast(room, `Jogador ${slot + 1} não voltou.`); });
    broadcast(room, `Jogador ${slot + 1} desconectou. Aguardando 30 s.`);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`Heroes of the Sewer em http://localhost:${PORT}`));
