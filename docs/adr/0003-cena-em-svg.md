# ADR 0003: Cena da sala em HTML/SVG

- Status: PROPOSTA (validada no PoC 3)
- Data: 2026-12-12

## Contexto

A sala é "quase um joguinho": personagens andando livremente, telão, DJ, chat e fila. Precisa rodar
bem no navegador comum e ser acessível.

## Decisão proposta

Desenhar a cena com HTML e SVG, sem canvas nem engine de jogo no protótipo. O cliente envia só o
destino do personagem; o servidor limita e valida; todos interpolam a 160 px/s. Profundidade por y.

## Evidência

RESULTADO VALIDADO (PoC 3, nuvem, 2026-12-12): 30 personagens a 60 fps de média (mínimo 59) e
~1,1 KB/s por cliente.

## Alternativas consideradas

- **Canvas/WebGL (ex.: Pixi, Phaser):** mais desempenho com centenas de personagens, porém pior
  acessibilidade e mais dependências.

## Consequências

- DOM acessível e estilizável com CSS; arte vetorial fácil de trocar.
- Limite prático de personagens por sala ainda não medido acima de 30.

## Critério de reconsideração

Queda abaixo de 50 fps em aparelho modesto com a lotação alvo da sala.
