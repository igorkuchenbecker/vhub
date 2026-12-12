# Resultados dos PoCs

Status: Technical Research. Cada linha diz onde e como foi medido. Medições num único computador
não valem como validação; os números de verdade vêm de aparelhos e redes reais.

## PoC 1 · sincronização com áudio local

**Rodada 1 · 2026-12-12 · ambiente de nuvem do Claude (Linux, Chrome headless, 3 abas no mesmo computador)**

Comando: `node measure/sync.ts`, 45 s, faixa de cliques + arpejo, correção com salto acima de 200 ms.
"Regime" exclui os 3 s depois de cada troca de faixa.

| Cliente | Rede simulada | p50 (ms) | p95 total (ms) | p95 em regime (ms) | máx (ms) |
| --- | --- | --- | --- | --- | --- |
| A | local | 25.4 | 115.3 | 38.9 | 157.6 |
| B | atraso 200 ms + jitter 50 ms | 25.3 | 79.7 | 39.2 | 153.8 |
| C | local, queda de 10 s aos 15 s | 25.3 | 103.7 | 38.9 | 157.4 |

- Queda de 10 s: o cliente continua tocando pelo próprio relógio durante a queda e estava dentro da meta 0,05 s depois de reconectar.
- Dois "pular" no mesmo instante: exatamente uma faixa pulada (click-60 → tones-45).
- Em regime, as metas da proposta (p95 < 50 ms local, < 100 ms com rede ruim) foram atingidas **neste ambiente**.
- O p95 total sobe por causa do início de cada faixa: o cliente começa ~150 a 240 ms atrasado
  (tempo de `play()` e carregamento). Baixar o limite de salto de 400 para 200 ms reduziu o pico de 242 para 158 ms.
  Próximo passo: compensar a latência de início medida, em vez de corrigir depois.

**Limitações:** headless sem saída de áudio real; mesmo computador (relógios idênticos, então a estimativa de
relógio não foi realmente posta à prova); nenhum celular, nenhum Bluetooth. Pendente: rodada no computador
e no celular do Igor.

## PoC 2 · YouTube sincronizado

**Não medido.** Implementado em `poc/02-youtube/`, mas o ambiente de nuvem onde foi escrito não
alcança youtube.com. Primeira medição pendente no computador do Igor (ver README do PoC).

## PoC 3 · sala com personagens

**Rodada 1 · 2026-12-12 · ambiente de nuvem (Linux, Chrome headless, 1440×900)**

Comando: `npm run bots -- 29` e `node measure/avatars.ts`, 20 a 30 s, com faixa tocando, votos e chat.

| Medida | Resultado | Meta (HIPÓTESE) |
| --- | --- | --- |
| Personagens na sala | 30 (29 bots + 1 medidor) | 30 |
| Quadros/s | média 60, mínimo 59 | ≥ 55 no desktop |
| Recebido por cliente | média 1,1 KB/s, pico 1,7 KB/s | < 5 KB/s |

![Captura da sala com 30 personagens](img/poc3-sala.png)

**Leitura:** neste ambiente, HTML/SVG cumpre a meta com folga, sem precisar de canvas.
**Limitações:** headless com renderização por software em máquina de 4 núcleos; nenhum celular testado
(meta: ≥ 30 quadros/s). Pendente: rodada no celular do Igor.
