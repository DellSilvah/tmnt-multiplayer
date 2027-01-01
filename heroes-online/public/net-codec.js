'use strict';
// Formato da rede, usado pelo servidor e pelo navegador: envia só o que mudou
(root => {
  const LISTS = ['heroes', 'enemies', 'props'];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const byKey = list => new Map(list.map((o, i) => [o.id ?? i, o]));
  const wire = state => JSON.parse(JSON.stringify(state, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));

  function encode(prev, next) {
    const delta = {};
    for (const key in next) {
      if (same(prev[key], next[key])) continue;
      if (!LISTS.includes(key)) { delta[key] = next[key]; continue; }
      const old = byKey(prev[key]);
      delta[key] = [...byKey(next[key])].map(([id, item]) =>
        [id, Object.fromEntries(Object.entries(item).filter(([f, v]) => !same(old.get(id)?.[f], v)))]);
    }
    return delta;
  }
  function decode(prev, delta) {
    const state = { ...prev, ...delta };
    for (const key of LISTS) {
      if (!delta[key]) continue;
      const old = byKey(prev[key]);
      state[key] = delta[key].map(([id, changes]) => ({ ...old.get(id), ...changes }));
    }
    return state;
  }
  const api = { wire, encode, decode };
  if (typeof module === 'object') module.exports = api; else root.NetCodec = api;
})(this);
