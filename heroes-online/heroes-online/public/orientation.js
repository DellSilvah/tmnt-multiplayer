'use strict';
// Mostra o aviso "gire o celular" somente em celulares na vertical
(() => {
  const matches = query => window.matchMedia(query).matches;

  function update() {
    const touchOnly = matches('(pointer: coarse)') && matches('(hover: none)');   // exclui PC, mesmo com tela de toque
    const smallScreen = Math.min(screen.width, screen.height) <= 600;              // exclui tablets e monitores
    const portrait = matches('(orientation: portrait)');
    document.documentElement.classList.toggle('phone-portrait', touchOnly && smallScreen && portrait);
  }

  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
})();
