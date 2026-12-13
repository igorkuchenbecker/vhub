# vhub: protótipo

Código de produto do vhub (Modo 04, autorizado pelo Igor em 2026-12-12). Escopo, critérios de
aceitação e riscos estão na proposta do Modo 04; produto e arquitetura em `../docs/`.

## Rodar

Requer Node 22.18 ou mais novo.

```sh
cd app
npm install
npm run dev         # servidor (8787) + cliente; abra http://localhost:5173
npm test            # testes unitários e de integração
npm run typecheck
```

Na página inicial, crie uma sala de música ou de live e mande o link `/r/CODIGO`. Para ver como
outra pessoa, abra o link numa janela anônima (cada aba é uma pessoa).

Teste de fumaça no navegador (Playwright instalado à parte, não é dependência):

```sh
npm run dev &
PLAYWRIGHT_MODULE=/caminho/do/playwright/index.mjs node measure/smoke.mjs
```

Ele cria uma sala, entra com três pessoas, monta a lista, entra na cabine, vota, reage, conversa,
anda, silencia alguém e recarrega a página para conferir que a pessoa volta com o mesmo lugar.

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `shared/` | Protocolo, validação, relógio, sincronia e espaço da sala. Usado pelo servidor e pelo navegador. |
| `server/` | Servidor HTTP + WebSocket, registro de salas em memória, regras da sala (`room.ts`). |
| `web/` | Cliente: início, escolha de personagem, cena SVG, cabine, painéis e chat. |
| `measure/` | Scripts de navegador para fumaça e medição (Playwright à parte). |
| `test/` | Testes com vitest; `server.test.ts` sobe o servidor de verdade. |

## Regras da sala (resumo)

- **Rodízio de DJs** (ADR 0004): quem tem faixas na lista entra na fila de DJs; na vez, toca a primeira
  faixa da própria lista, que vai para o fim dela, e o DJ volta para o fim da fila. Quem sai da cabine
  no meio da faixa encerra a faixa. Quem cai mantém lugar e vez por 30 s.
- **Pular** exige a versão atual da sala: dois pulos simultâneos pulam uma faixa só.
- **Faixas locais** só vêm do catálogo do servidor; vídeos do YouTube são validados pelo formato do id.
- **Sala de live** (ADR 0006): a moderação escolhe o canal (Twitch ou YouTube). Kick fica de fora.
- **Moderação**: dono e moderadores expulsam, silenciam e tiram DJs; só o dono nomeia moderadores e gera
  link novo. Quem é expulso não volta com a mesma identidade.
- **Limites**: chat 5 mensagens a cada 5 s (500 caracteres), reações 10 a cada 10 s, movimento 10 por
  segundo, 50 pessoas por sala, 500 salas por servidor. Tudo em memória: reiniciar apaga as salas.

## Ainda não verificado

- Navegador testado só no Chromium headless da nuvem; falta Firefox, Safari e celular.
- Ainda sem som: a reprodução sincronizada chega no PR 3.
- A duração de vídeos do YouTube vem do cliente (com teto de 2 h); o servidor não consulta o YouTube.
