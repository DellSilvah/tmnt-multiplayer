# Heroes of the Sewer

## Rodar no seu computador (Node.js 18 ou mais novo)
    npm install
    npm start
Abra http://localhost:3000. Em outro aparelho da mesma rede Wi-Fi: http://IP-DO-COMPUTADOR:3000

## Publicar na internet
Use uma hospedagem de Node.js com suporte a WebSocket (ex.: Render, Railway, Fly.io).
1. Envie esta pasta a um repositório no GitHub (sem node_modules).
2. Crie um serviço web a partir dele. Build: `npm install`. Início: `npm start`.
3. Defina a variável TRUST_PROXY=1 (limite de tentativas por IP atrás do proxy).
4. Envie o endereço https gerado aos dois jogadores.
Use uma única instância: as salas ficam na memória e somem quando o servidor reinicia.

## Estrutura
- server.js: conexão, eventos e limites
- rooms.js: salas, vagas e reconexão
- match.js: partida autoritativa no servidor
- public/: jogo (game.js), sala (multiplayer.js) e partida online (coop.js)
