# ADR 0001: Servidor autoritativo para o estado da sala

- Status: PROPOSTA (validada no PoC 1, aguardando aprovação do Igor)
- Data: 2026-12-12

## Contexto

Várias pessoas mudam a mesma sala ao mesmo tempo: entrar na fila, votar, pular, andar. Sem uma
fonte de verdade, clientes divergem e comandos simultâneos geram resultados diferentes em cada tela.

## Decisão proposta

Um servidor único guarda o estado de cada sala. Clientes enviam **comandos** com id; o servidor
valida, aplica, incrementa a versão e difunde o novo estado. Comandos repetidos ou baseados em
versão antiga (quando a ordem importa, como pular) são rejeitados. O relógio do cliente é
alinhado ao do servidor por amostras estilo NTP.

## Alternativas consideradas

- **P2P / CRDT:** sem servidor central, mas sem autoridade para moderação e votos; mais complexo.
- **Cliente líder (host):** simples, mas a sala cai quando o host sai.

## Evidência

RESULTADO VALIDADO (PoC 1, nuvem, 2026-12-12): p95 em regime ~39 ms entre clientes, inclusive com
200 ms + 50 ms de jitter simulados; dois pulos simultâneos geram exatamente um pulo. Detalhes em
`docs/research/poc-results.md`.

## Consequências

- Precisa de um processo de servidor sempre ligado (custo de hospedagem).
- Moderação e regras ficam num lugar só.
- Reversibilidade: média; o protocolo de comandos poderia migrar para outro transporte.

## Critério de reconsideração

Se uma sala precisar de mais de um servidor (escala horizontal), revisar a distribuição de salas.
