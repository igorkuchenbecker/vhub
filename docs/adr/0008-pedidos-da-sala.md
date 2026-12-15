# ADR 0008: Pedidos da sala (fila colaborativa com votos) dentro do rodízio de DJs

- Status: PROPOSTA (o Igor pediu em 2026-12-15 "fila de músicas colaborativa com votos e reações ao vivo
  nos bichos durante a música"; vira DECISÃO APROVADA com o merge do PR)
- Data: 2026-12-15

## Contexto

O [ADR 0004](0004-rodizio-de-djs.md) escolheu o rodízio de DJs e deixou a fila colaborativa como
possibilidade futura, se as salas ficassem vazias por falta de DJ. O Igor pediu a fila colaborativa com
votos. Trocar o rodízio pela fila tiraria a "vez" de cada DJ, que segue aprovada.

## Decisão

A sala entra no rodízio como mais um DJ:

- Qualquer pessoa (não silenciada) **pede** uma faixa para a sala: YouTube, Spotify ou faixa local, com
  as mesmas validações da lista do DJ. Quem pede já entra votando.
- Todo mundo **vota** (▲, liga e desliga) nos pedidos. A fila fica ordenada por votos; no empate, o
  pedido mais antigo vem antes. Pedir uma faixa que já está na fila vira um voto nela.
- Com pedidos esperando, **a vez da sala alterna com os DJs**: DJ, sala, DJ, sala... Sem DJs na fila, os
  pedidos tocam em sequência. Sem pedidos, o rodízio segue como antes.
- Limites: 3 pedidos esperando por pessoa, 40 pedidos por sala.
- Quem pediu pode retirar o pedido e pular a faixa que pediu; a moderação também.
- A duração real de um vídeo pedido é informada pelo player de quem pediu; se essa pessoa caiu,
  qualquer pessoa conectada informa (o cliente escolhe uma só, pelo menor id).
- Quem sai leva os próprios votos; o pedido dela continua na fila, com o nome guardado.

## Alternativas consideradas

- **Trocar o rodízio pela fila colaborativa:** desfaz o ADR 0004 e tira o protagonismo do DJ.
- **Modo de sala separado (só fila):** mais um tipo de sala para manter, e a pessoa teria que escolher
  antes de saber como a sala vai ser usada.
- **Pedidos só quando não há DJ:** os pedidos nunca tocariam numa sala com DJs ativos.

## Consequências

- `RoomState` ganha `requests`; `Playback` ganha `request` e usa `djId = "sala"` nas faixas pedidas.
- Três ações novas: `request-track`, `vote-request`, `remove-request`. O protocolo continua na versão 1
  (cliente e servidor saem juntos do mesmo repositório).

## Reversibilidade e reconsideração

Alta. Tirar os pedidos é apagar as ações e o ramo em `startNext`. Se a sala ficar dominada por pedidos,
dá para trocar a alternância por "uma vez da sala a cada N DJs".
