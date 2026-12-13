# vhub: protótipo

Código de produto do vhub (Modo 04, autorizado pelo Igor em 2026-12-12). Escopo, critérios de
aceitação e riscos estão na proposta do Modo 04; produto e arquitetura em `../docs/`.

## Rodar

Requer Node 22.18 ou mais novo. No Windows, se o PowerShell recusar `npm` ("execução de scripts foi
desabilitada"), use `npm.cmd` no lugar de `npm`.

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
anda, silencia alguém, põe um vídeo do YouTube na lista e recarrega a página para conferir que a
pessoa volta com o mesmo lugar.

Medição de sincronia (três navegadores headless tocando a faixa local):

```sh
PLAYWRIGHT_MODULE=/caminho/do/playwright/index.mjs node measure/sync.mjs http://localhost:5173 40
```

## Abrir para outras pessoas (túnel da Cloudflare)

Para testar com amigos, o servidor roda no seu PC e a Cloudflare cria um link público temporário
(túnel rápido, sem conta). O link só funciona enquanto o PC e os dois terminais estiverem abertos.

1. Instale o `cloudflared` uma vez (Windows): `winget install --id Cloudflare.cloudflared`
   (feche e abra o PowerShell depois).
2. Terminal 1, na pasta `app`: `npm.cmd run public`. Isso gera o site pronto (`dist/`) e serve tudo
   em `http://localhost:8787`. Pare o `npm.cmd run dev` antes, se estiver rodando.
3. Terminal 2: `cloudflared tunnel --url http://localhost:8787`. Procure a linha com
   `https://algo-aleatorio.trycloudflare.com`: esse é o endereço para mandar.
4. Abra esse endereço, crie a sala e use "Copiar link".

No modo público:
- a Twitch fica desligada até a leitura do Twitch Developer Agreement (pendência). YouTube e as
  faixas de teste funcionam;
- o WebSocket só aceita páginas do próprio endereço, e o limite de criar salas conta o IP real
  de cada pessoa (cabeçalho `CF-Connecting-IP` do túnel);
- RISCO: quem tiver o link entra. A moderação é a do protótipo (expulsar, silenciar, link novo).
- FATO VERIFICADO (docs da Cloudflare, 13/12/2026): o túnel rápido é para testes, sem garantia de
  ficar no ar, com até 200 requisições simultâneas, e o endereço muda a cada vez.

## Reprodução

- Na aba Cabine, adicione faixas do catálogo local ou vídeos do YouTube. Use **Pôr no topo** para
  escolher a faixa que vai tocar na sua próxima vez como DJ.
- Para buscar por título ou artista na própria sala, habilite a YouTube Data API v3 e configure
  `YOUTUBE_API_KEY` no ambiente do servidor antes de iniciá-lo. A chave só é enviada pelo servidor a
  `www.googleapis.com`. A adição por link ou ID e o catálogo local funcionam sem a chave.
- Cada pessoa toca no próprio navegador; o servidor só diz o que toca e quando começou.
- Faixas locais tocam num `<audio>` com correção por velocidade (até ±5%) e salto acima de 200 ms.
- Vídeos tocam no player oficial do YouTube, no telão, visível e sem nada por cima. Sem controle de
  velocidade: só salta quando o desvio passa de 200 ms. Nada toca em segundo plano.
- A duração e o título reais de um vídeo vêm do player do DJ na primeira vez que ele toca; até lá a
  duração é provisória (10 min). Se o vídeo não abrir para alguém, só essa pessoa fica "não consegue
  tocar" e a sala segue.
- Se o navegador bloquear o som automático, aparece o botão "Ativar som" na barra do topo.

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `shared/` | Protocolo, validação, relógio, sincronia e espaço da sala. Usado pelo servidor e pelo navegador. |
| `server/` | Servidor HTTP + WebSocket, registro de salas em memória, regras da sala (`room.ts`). |
| `web/` | Cliente: início, escolha de personagem, cena SVG, cabine, painéis e chat. |
| `measure/` | Scripts de navegador para fumaça e medição (Playwright à parte). |
| `scripts/` | `gen-audio.ts` gera as faixas de teste do catálogo local (feitas pelo vhub). |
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

## Sala de live

- A moderação escolhe o que vai no telão: canal da Twitch (login ou link `twitch.tv/...`) ou live do
  YouTube (link ou id). O servidor só guarda o canal; cada pessoa vê no player oficial, com o atraso do
  próprio player. Não há sincronia de posição (Twitch e YouTube não expõem a posição ao vivo).
- Twitch: o player recebe `parent` com o domínio da página e fica com no mínimo 400×300. Em telas com
  menos de 533 px de largura o mínimo não cabe.
- YouTube: embed oficial em modo de privacidade (`youtube-nocookie.com`).
- Kick fica de fora até a resposta da Kick sobre os termos (ADR 0006).

## Ainda não verificado

- Navegador testado só no Chromium headless da nuvem; falta Firefox, Safari e celular.
- YouTube não abre na nuvem onde o protótipo foi testado: o caminho de falha foi verificado (aviso e
  "não consegue tocar"), mas tocar um vídeo de verdade e a meta de 250 ms ficam para a rodada local.
- Lives da Twitch e do YouTube também não abrem na nuvem: só foi verificado que o player oficial entra
  no telão com a URL e o tamanho certos. HIPÓTESE: a Twitch aceita `parent=localhost` em http; se não
  aceitar, o teste local precisa de HTTPS.
- Twitch Developer Agreement não lido por inteiro (a página não carregou para o agente).
- A duração de vídeos do YouTube vem do cliente (com teto de 2 h); o servidor não consulta o YouTube.
