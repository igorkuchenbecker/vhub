# ADR 0004: Rodízio de DJs

- Status: DECISÃO APROVADA pelo Igor em 2026-12-12
- Data: 2026-12-12

## Contexto

Numa sala de música, alguém precisa decidir o que toca. As opções eram uma fila colaborativa
(qualquer um adiciona faixas) ou um rodízio de DJs (cada DJ toca uma faixa da própria lista, na vez).

## Decisão

Rodízio de DJs. Quem quer tocar entra na fila de DJs; na sua vez, toca a próxima faixa da própria
lista e volta para o fim. Woot/meh valem para a faixa atual e zeram a cada faixa. Moderadores podem
pular ou remover um DJ.

## Alternativas consideradas

- **Fila colaborativa:** mais simples, porém sem a "vez" de cada pessoa e mais sujeita a uma pessoa
  dominar a sala.

## Consequências

- Dá protagonismo ao DJ, combina com a cena (cabine de DJ) e com a referência de estilo.
- Precisa de estados extras: fila de DJs, lista pessoal, DJ atual, saída do DJ no meio da faixa.

## Reversibilidade e reconsideração

Média. Uma fila colaborativa pode ser outro modo de sala no futuro, se testes mostrarem salas
vazias por falta de DJs.
