'use strict';
// Gerenciamento de salas (sem rede: fácil de testar e de expandir)
const crypto = require('crypto');
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sem I, O, 0 e 1
const CODE_RE = new RegExp(`^[${ALPHABET}]{6}$`);
const MAX_PLAYERS = 2, MAX_ROOMS = 500, GRACE_MS = 30000;
const rooms = new Map();   // código -> { code, players: [jogador|null, jogador|null] }

const newCode = () => Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const newPlayer = socketId => ({ token: crypto.randomUUID(), socketId, ready: false, timer: null });

function create(socketId) {
  if (rooms.size >= MAX_ROOMS) return { error: 'Servidor cheio. Tente mais tarde.' };
  let code;
  do code = newCode(); while (rooms.has(code));
  const room = { code, players: [newPlayer(socketId), null] };
  rooms.set(code, room);
  return { room, slot: 0 };
}
function join(code, socketId) {
  if (typeof code !== 'string' || !CODE_RE.test(code)) return { error: 'Código inválido.' };
  const room = rooms.get(code);
  if (!room) return { error: 'Sala não encontrada.' };
  const slot = room.players.indexOf(null);   // vaga em reconexão continua reservada
  if (slot < 0) return { error: 'Sala lotada.' };
  room.players[slot] = newPlayer(socketId);
  return { room, slot };
}
function rejoin(code, token, socketId) {
  const room = typeof code === 'string' && rooms.get(code);
  const slot = room ? room.players.findIndex(p => p && p.token === token) : -1;
  if (slot < 0) return { error: 'A sala expirou.' };
  const player = room.players[slot], oldSocket = player.socketId;
  clearTimeout(player.timer);
  player.socketId = socketId;
  return { room, slot, oldSocket };
}
function remove(room, slot) {
  clearTimeout(room.players[slot]?.timer);
  room.players[slot] = null;
  if (room.players.every(p => !p)) rooms.delete(room.code);
}
function disconnect(room, slot, onExpire) {
  const player = room.players[slot];
  player.socketId = null;
  player.ready = false;
  player.timer = setTimeout(() => { remove(room, slot); onExpire(); }, GRACE_MS);
}
const publicState = room => ({   // nunca expõe tokens
  code: room.code,
  mode: room.mode || '',
  players: room.players.map(p => p && { connected: !!p.socketId, ready: p.ready })
});
module.exports = { create, join, rejoin, remove, disconnect, publicState, MAX_PLAYERS };
