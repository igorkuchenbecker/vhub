# ADR 0024: Pista que reage à música

- Status: PROPOSTA (o Igor pediu em 2026-12-20 uma pista que reage à música: ladrilhos que acendem, globo
  girando e luzes da caixa de som piscando quando alguém curte; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20
- Números 0021 a 0023 ficam com a frente dos bichos em pixel art, celular e detalhes; 0025 e 0026 com
  paredes e formatos de sala.

## Decisão

- **Sem ler o áudio.** O som vem dos players oficiais (YouTube, Spotify), que não deixam ler as batidas,
  e o vhub não retransmite áudio (AGENTS.md, princípio 5). O "ritmo" é um compasso fixo de 500 ms
  (120 batidas por minuto), com a mesma fase para todo mundo: contada do `startedAt` da faixa no relógio
  do servidor (`beatDelay` em `web/dance-floor.ts`). Não acompanha a batida real da música.
- **Energia da pista (0 a 3)**, só no cliente, a partir do que todo mundo já recebe: nada tocando (0);
  tocando, só a pista 4 × 4 do meio pisca (1); alguém curtiu, acendem os anéis até a borda do meio (2);
  metade ou mais de quem ouve curtiu (quem toca não conta), a sala inteira pisca mais rápido (3).
- **Ladrilhos:** cada ladrilho fora do palco ganha uma luz (`.dance-tile` com `data-ring`, `data-x`,
  `data-y`), em xadrez: metade acende numa batida, a outra metade na seguinte. CSS em `web/scene.css`.
- **"Curti!":** onda de luz branca a partir do ladrilho de quem curtiu (até 6 ladrilhos, 70 ms por
  ladrilho, Web Animations API) e as luzinhas das caixas de som piscam todas juntas por 1,2 s.
- **Globo:** um globo espelhado pendurado em cima da pista, à direita do palco, com as facetas trocando a
  cada batida e pontos de luz girando pelo chão (mais rápido na energia 3). O globo da loja e as luzinhas
  novas da caixa de som também piscam na batida.
- **Movimento reduzido:** sem animação; a pista só fica mais clara conforme a energia.

## Riscos e limites

- O compasso fixo não bate com a música; quem dança na batida certa vai notar. Ler o BPM exigiria acesso ao
  áudio ou a uma API de análise de faixa, fora do que os provedores permitem hoje (PENDÊNCIA, não decidido).
- A energia é calculada em cada navegador com os votos e a lista de pessoas; pode diferir por um instante
  enquanto as mensagens chegam.
- O formato da sala (ADR 0026) muda quais ladrilhos existem; as luzes seguem os ladrilhos do formato.
