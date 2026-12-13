# ADR 0006: Salas para assistir lives (Twitch, Kick, YouTube)

- Status: DECISÃO APROVADA pelo Igor em 2026-12-12, ao autorizar o Modo 04 (sala de live com YouTube e Twitch; Kick fora)
- Data: 2026-12-12

## Contexto

O Igor pediu a possibilidade de criar uma sala para assistir lives da Twitch, da Kick e do YouTube
juntos, com a mesma cena de personagens e chat.

FATOS VERIFICADOS (2026-12-12):

- **Twitch** (dev.twitch.tv/docs/embed, /docs/embed/video-and-clips): o embed exige o parâmetro
  `parent` com o domínio do site, HTTPS, player sem sobreposição e tamanho mínimo de 400×300.
  A API JS tem `seek` e `getCurrentTime` só para VODs, não para transmissões ao vivo; expõe eventos
  como ONLINE, OFFLINE e PLAYBACK_BLOCKED.
- **Kick** (help.kick.com, atualizado em 27/10/2026): embed por iframe `https://player.kick.com/CANAL`
  com parâmetros `autoplay`, `muted` e `allowfullscreen`. Não há API JS oficial de controle
  (issue #445 aberta no KickDevDocs, 30/10/2026).
- **Termos de desenvolvedor da Kick:** usar o player embutível oficial, não cobrar para assistir,
  não cobrir o player, e embeds "must not be used on websites that (a) have a primary purpose to
  share or host content".
- **YouTube:** lives usam o mesmo IFrame Player e as mesmas regras de visibilidade do ADR 0002.

## Decisão proposta

Um segundo tipo de sala, **Live**. O servidor sincroniza só **qual canal está no telão** (provedor +
canal), quem pode trocá-lo e o estado online/offline. Não há sincronia de posição: cada pessoa vê o
ao vivo com a latência do próprio player. O telão mostra o player oficial, visível, sem nada por
cima; personagens e chat ficam ao redor dele.

## Riscos e pendências

- RISCO: a cláusula da Kick sobre sites cujo "primary purpose" é compartilhar conteúdo é ambígua
  para um site de assistir junto. Recomendação: perguntar à Kick antes de lançar o adaptador Kick.
- PENDÊNCIA: ler o Twitch Developer Agreement completo antes de lançar o adaptador Twitch. Tentativa em
  2026-12-13: a página oficial (legal.twitch.com/legal/developer-agreement) só carrega o texto via
  JavaScript e a ferramenta de leitura não obteve o conteúdo. O protótipo usa só o embed oficial por
  iframe, roda localmente e não é publicado; antes de qualquer hospedagem pública, alguém precisa ler o
  acordo no navegador.
- PENDÊNCIA: o domínio de produção precisa estar no `parent` da Twitch; ambiente local exige HTTPS.
- HIPÓTESE: diferenças de latência entre pessoas (segundos) podem estragar reações a momentos da
  live; medir em teste.

## Alternativas consideradas

- **Sincronizar posição da live:** RESTRIÇÃO, Twitch e Kick não expõem posição ao vivo.
- **Retransmitir a live pelo servidor:** RESTRIÇÃO, viola os termos.

## Critério de reconsideração

Resposta da Kick ou da Twitch sobre o uso; surgimento de API oficial de latência/posição ao vivo.
