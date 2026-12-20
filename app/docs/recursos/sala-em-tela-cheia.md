# Sala em tela cheia e chat em balões

- A sala ocupa a tela toda. **Cabine, Pessoas, Móveis** (e **Telão**, nas salas de live) ficam numa fileira
  acima da sala: aperte para abrir o painel ao lado (no celular, embaixo) e aperte de novo, ou Esc, para fechar.
- O **chat** é a barra de baixo. O que cada um diz aparece em balão sobre o bicho, sobe devagar, é empurrado
  pelos balões novos e some depois de alguns segundos. Os avisos da sala aparecem no canto de baixo.
- Código: `web/layout.css`, `showBubble` e `placeBubbles` em `web/room-view.ts`.
  [ADR 0027](../../../docs/adr/0027-sala-em-tela-cheia-e-chat-em-baloes.md).
