# vhub: protótipo

Código de produto do vhub (Modo 04, autorizado pelo Igor em 2026-12-12). Escopo, critérios de
aceitação e riscos estão na proposta do Modo 04; produto e arquitetura em `../docs/`.

## Rodar

Requer Node 22.18 ou mais novo. No Windows, se o PowerShell recusar `npm` ("execução de scripts foi
desabilitada"), use `npm.cmd` no lugar de `npm`.

```sh
cd app
npm install
npm run dev         # servidor (8787) + cliente; abra http://127.0.0.1:5173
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
4. Abra esse endereço, cole a **chave de anfitrião** que aparece no Terminal 1 e crie a sala.
   Depois use "Copiar link" e mande o convite só para quem você chamar.

### Quem entra (convite)

- **Chave de anfitrião**: no modo público, só cria salas quem tem a chave impressa pelo
  `npm.cmd run public`. Sem ela, quem descobrir o endereço do túnel não cria salas nem usa a busca do
  YouTube. A chave muda a cada vez que o servidor sobe; para fixar uma (8 caracteres ou mais), use
  `$env:VHUB_HOST_KEY = "sua-chave"` antes do `npm.cmd run public`. O navegador lembra a chave.
- **Código de convite**: cada sala tem um código sorteado (12 caracteres) que vai no link
  `/r/CODIGO`. O servidor confere o código na página e no WebSocket: sem ele não se entra, e o id
  da sala só serve para quem já estava nela voltar. Quem recebeu só o código pode colar no campo
  "Recebeu um convite?" da página inicial.
- O dono vê o código na aba **Pessoas** e pode **Trocar código**: o código e o link antigos param
  de funcionar na hora, e quem já está na sala continua. Para tirar alguém que já entrou, use
  expulsar (e troque o código, para a pessoa não voltar com o link antigo).

No modo público:
- a Twitch fica desligada até a leitura do Twitch Developer Agreement (pendência). YouTube e as
  faixas de teste funcionam;
- o WebSocket só aceita páginas do próprio endereço, e o limite de criar salas conta o IP real
  de cada pessoa (cabeçalho `CF-Connecting-IP` do túnel);
- RISCO: quem tiver o link de convite entra, então mande só para quem você chamou. Se o link vazar,
  troque o código. A moderação é a do protótipo (expulsar, silenciar, trocar código).
- FATO VERIFICADO (docs da Cloudflare, 13/12/2026): o túnel rápido é para testes, sem garantia de
  ficar no ar, com até 200 requisições simultâneas, e o endereço muda a cada vez.

## Spotify (cada pessoa na própria conta)

O DJ pode pôr playlists, álbuns ou faixas do Spotify na lista. Cada pessoa ouve na **própria conta
Spotify Premium**, num player "vhub" no navegador; a sala só combina qual faixa toca e em que ponto.
Nenhum áudio passa pelo vhub, e o servidor nunca vê os tokens (login com PKCE direto no Spotify).

Limites (FATO VERIFICADO, docs do Spotify, 13/12/2026; detalhes no ADR 0007):
- só toca para quem tem **Premium**; quem não tem vê capa, nome e o link "Ouvir no Spotify";
- o app fica no tier **Personal**: até **5 contas**, cadastradas uma a uma no Dashboard;
- o Spotify não aceita `localhost`: abra o vhub por `http://127.0.0.1:5173`;
- o navegador precisa do **Widevine** (DRM): Chrome, Edge e Firefox têm. O Zen (em dezembro de 2026),
  o LibreWolf e o Brave sem Widevine não tocam; o vhub detecta e avisa no telão.

### Criar o Client ID (uma vez)

1. Entre em <https://developer.spotify.com/dashboard> com a sua conta Spotify (Premium) e aceite os termos.
2. **Create app**. Nome: `vhub (teste)` (não pode começar com "Spot"). Descrição: qualquer uma.
3. Em **Redirect URIs**, adicione e clique em **Add** para cada uma:
   - `http://127.0.0.1:5173/spotify/callback` (rodando com `npm.cmd run dev`);
   - `http://127.0.0.1:8787/spotify/callback` (rodando com `npm.cmd run public`, abrindo direto no PC).
4. Em **Which API/SDKs are you planning to use?**, marque **Web API** e **Web Playback SDK**. Salve.
5. Na página do app, copie o **Client ID** (32 letras e números). O client secret **não** é usado.
6. Em **User Management**, cadastre o nome e o e-mail da conta Spotify de cada pessoa que vai ouvir
   (até 5, contando você). Quem não estiver na lista recebe erro ao conectar.

### Rodar com o Spotify ligado (PowerShell)

```powershell
cd app
$env:SPOTIFY_CLIENT_ID = "cole_o_client_id_aqui"
npm.cmd run dev
```

Abra `http://127.0.0.1:5173`, crie a sala, vá em **Cabine → Spotify → Conectar Spotify**, autorize e
cole um link de playlist (ou escolha uma das suas). Entre na fila de DJs. O `$env:` vale só para aquele
terminal; para deixar fixo: `setx SPOTIFY_CLIENT_ID "..."` e abra um PowerShell novo.

### Pelo túnel da Cloudflare

O endereço `https://algo.trycloudflare.com` muda a cada vez que o túnel abre. Então, a cada túnel novo:

1. Terminal 1: `$env:SPOTIFY_CLIENT_ID = "..."` e `npm.cmd run public`.
2. Terminal 2: `cloudflared tunnel --url http://localhost:8787` e copie o endereço.
3. No Dashboard, em **Edit settings → Redirect URIs**, adicione `https://ENDEREÇO-DO-TUNEL/spotify/callback`
   e salve (dá para apagar as antigas).

Cada amigo precisa estar no **User Management** e ter Premium. Sem isso, ele vê a faixa no telão e
continua na sala, mas não ouve.

### Como funciona

- O DJ lê a playlist com o próprio token (`GET /playlists/{id}/items`, até 200 itens, entram até 50
  faixas). Podcasts, arquivos locais e playlists criadas pelo próprio Spotify ficam de fora.
- Cada ouvinte manda o próprio player tocar a faixa na posição da sala (`PUT /me/player/play`) e o
  vhub corrige por salto quando o desvio passa de 400 ms (HIPÓTESE, não medido com o Spotify real).
- Se a pessoa puser o Spotify para tocar em outro aparelho, o vhub retoma uma vez; se acontecer de
  novo, desiste até a próxima faixa e avisa.

## XP

- Ao lado de "Meu perfil" aparecem o nível e a barra de XP; a aba Pessoas mostra o nível de cada um.
- O XP vem do **tempo na sala**, não do tempo vendo o vídeo: +2 a cada 5 min, se a sala tem 2+
  pessoas e você falou, reagiu, votou, pediu ou andou nos últimos 10 min (ausente não conta). Também
  +5 por woot de outra pessoa na faixa que você tocou como DJ e +10 quando um pedido seu toca (até 3
  por hora). Tetos por dia: 120 de tempo, 300 no total.
- Com o perfil salvo, o XP e os tetos do dia ficam guardados e continuam na próxima visita. Sem perfil
  salvo (`VHUB_DB=off`), ou com o mesmo perfil em outra aba ao mesmo tempo, o XP daquela aba vale só
  pela sessão ([ADR 0010](../docs/adr/0010-xp-por-tempo-na-sala.md)).
- Para testar sem esperar, suba o servidor com `VHUB_XP_RAPIDO=1` (no PowerShell:
  `$env:VHUB_XP_RAPIDO = "1"` antes do `npm.cmd run dev` ou `npm.cmd run public`): 5 min viram 10 s.
  Duas abas são duas pessoas, então dá para testar sozinho.

## Loja e cosméticos

- O botão **Loja** (ao lado do nível) mostra 12 itens em 5 slots: cabeça, costas (asas, capa), aura, pet
  e nome dourado. Cada um tem preço fixo em pontos e nível mínimo, e o cartão mostra o seu bicho já
  com o item.
- Pontos: 1 por XP ganho. Gastar não baixa o nível. A loja precisa do perfil salvo (abaixo).
- Comprou, toque em **Equipar**; **Tirar** guarda o item. Os acessórios grátis seguem no mini perfil.
- Detalhes: [ADR 0012](../docs/adr/0012-cosmeticos-e-loja.md).

## Guias de cada recurso novo

Desde 2026-12-20, cada recurso novo tem o seu guia em [`docs/recursos/`](docs/recursos/), um arquivo por
recurso (assim PRs abertos ao mesmo tempo não brigam por este README). Por exemplo:
[sala isométrica e móveis](docs/recursos/sala-isometrica-e-moveis.md).

## Placar e ranking

- **Placar da noite** (aba Pessoas): quem mais ganhou XP nesta sala e quantos woots a faixa recebeu.
  Some quando a sala fecha.
- **Ranking** (botão ao lado da Loja): Semana (desde segunda 0h de Brasília), DJ da semana (XP de woots)
  e Todos os tempos. Precisa do perfil salvo; dá para sair marcando "Não mostrar meu perfil no ranking".
- Detalhes: [ADR 0013](../docs/adr/0013-placar-e-ranking.md).
- **Curtidas e medalhas:** cada woot de outra pessoa numa faixa sua (como DJ, ou num pedido seu na vez
  da sala) é uma curtida, guardada no perfil. Medalhas fixas em 10, 50, 100, 500, 1 mil, 5 mil, 10 mil…
  aparecem na aba Pessoas e no ranking, e a sala inteira vê quando alguém ganha uma. Aba **Curtidas** no
  ranking (desde sempre); **DJ da semana** conta curtidas da semana. [ADR 0015](../docs/adr/0015-curtidas-e-medalhas.md).
- **Gestos e perfil:** 👋 acena, 🕺 dança e 🪑 senta (dançar e sentar duram até você andar ou apertar de
  novo). Clique no bicho de alguém para ver o perfil: nível, curtidas, medalha, placar da noite e cosméticos.
  [ADR 0017](../docs/adr/0017-gestos-e-perfil-ao-clicar.md).
- **Quarto e salas abertas:** **Meu quarto** (página inicial) abre uma sala de música só sua, que volta sempre
  no mesmo link. O dono de qualquer sala dá um nome e marca "Mostrar na lista" (aba Pessoas) para ela aparecer
  em **Salas abertas**, onde qualquer um entra sem convite. `VHUB_QUARTOS=off` desliga os quartos.
  [ADR 0018](../docs/adr/0018-quarto-proprio-e-salas-abertas.md).
- **Trocas:** na aba Pessoas, **trocar** abre uma janela para os dois: cada um marca os cosméticos que oferece
  e confirma; mudar a oferta desfaz as confirmações, e a troca só acontece com as duas. Precisa de perfil salvo.
  [ADR 0019](../docs/adr/0019-trocas.md).

## Atualizar sem perder a sala

- As salas ficam guardadas no mesmo `app/data/vhub.db` dos perfis. Para atualizar: **Ctrl+C** no
  terminal do `npm.cmd run public`, `git pull`, `npm.cmd run public` de novo. **Deixe o `cloudflared`
  aberto** no outro terminal, senão o endereço muda.
- Quem estava na sala vê "Reconectando…" e volta sozinho, no mesmo link, na mesma vaga e na mesma vez
  da fila, se o servidor voltar em até 3 min. Se o site mudou, a página recarrega sozinha.
- Salas guardadas há mais de 24 h não voltam. Para não guardar salas: `VHUB_SALAS=off`.
- Detalhes: [ADR 0014](../docs/adr/0014-sala-que-sobrevive-ao-reinicio.md).

## Perfil salvo (sem e-mail)

- Ao abrir o vhub, o navegador ganha um perfil anônimo no servidor: nome e bicho ficam salvos em
  `app/data/vhub.db` (SQLite, fora do Git). Outro caminho: `VHUB_DB`; desligar: `VHUB_DB=off`.
- No mini perfil, "Perfil salvo neste servidor" copia o **link de recuperação**, que abre o mesmo
  perfil em outro aparelho, e apaga o perfil do servidor. Quem tiver o link entra como você.
- Detalhes e riscos: [ADR 0011](../docs/adr/0011-perfil-que-dura.md).

## Configuração (`app/.env`)

- `npm run server`, `npm run dev` e `npm run public` leem `app/.env` sozinhos, se ele existir.
- Copie `app/.env.example` para `app/.env` e preencha só o que usar. O `.env` fica fora do git.
- Uma variável definida no terminal vence a do arquivo.

## Reprodução

- Na aba Cabine, adicione faixas do catálogo local ou vídeos do YouTube. Use **Pôr no topo** para
  escolher a faixa que vai tocar na sua próxima vez como DJ.
- Para buscar por título ou artista na própria sala, habilite a YouTube Data API v3 e configure
  `YOUTUBE_API_KEY` no ambiente do servidor antes de iniciá-lo (ou no arquivo `app/.env`, veja abaixo). A chave só é enviada pelo servidor a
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
| `web/` | Cliente: início, escolha de personagem, cena SVG, cabine, painéis e chat. A arte de fundo da sala fica em `web/public/art/`; origem e licença em `web/ARTE.md`. |
| `measure/` | Scripts de navegador para fumaça e medição (Playwright à parte). |
| `scripts/` | `gen-audio.ts` gera as faixas de teste do catálogo local (feitas pelo vhub). |
| `test/` | Testes com vitest; `server.test.ts` sobe o servidor de verdade. |

## Regras da sala (resumo)

- **Rodízio de DJs** (ADR 0004): quem tem faixas na lista entra na fila de DJs; na vez, toca a primeira
  faixa da própria lista, que vai para o fim dela, e o DJ volta para o fim da fila. Quem sai da cabine
  no meio da faixa encerra a faixa. Quem cai mantém lugar e vez por 30 s.
- **Pedidos da sala** (ADR 0008): qualquer pessoa pede uma faixa ("Pedir à sala" na busca, na sua lista ou
  no catálogo) e todo mundo vota ▲. Com pedidos esperando, a vez da sala alterna com os DJs e toca o
  pedido mais votado; sem DJs, os pedidos tocam em sequência. Até 3 pedidos esperando por pessoa.
- **Reações ao vivo**: com música tocando, a pista balança; cada emoji vira um movimento do bicho (pulo
  com coração, tremedeira com fogo, palmas, gargalhada...), "Curti!" dá um pulo e "Meh" murcha. Cinco
  reações em 6 s fazem a pista inteira pular junto. Tudo some com "reduzir movimento" do sistema.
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
