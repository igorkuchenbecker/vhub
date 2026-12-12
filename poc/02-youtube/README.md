# PoC 2 · YouTube sincronizado

Pergunta: o player oficial do YouTube, controlado pela
[IFrame Player API](https://developers.google.com/youtube/js_api_reference), sincroniza bem o
bastante para a sala, respeitando as regras de uso?

## Como rodar

Mesmo servidor do PoC 1 (`npm run server` e `npm run web`). Abra
`http://localhost:5173/02-youtube/` em duas janelas **visíveis lado a lado**, clique em
"Entrar e assistir" e cole um link de vídeo. Para vídeos adicionados com a sala já tocando,
acrescente `&dur=SEGUNDOS` ao link (sem a Data API, só o player sabe a duração).

## Regras respeitadas

- Player sempre visível, 480×270 (mínimo exigido: 200×200), nada sobreposto, um player por tela
  ([Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality)).
- Nenhuma tentativa de tocar em segundo plano ou separar o áudio
  ([Developer Policies](https://developers.google.com/youtube/terms/developer-policies)).
- Sem Data API e sem chave.

## O que medir

- Desvio p95 entre janelas (meta inicial: abaixo de 250 ms).
- Quantos saltos (`seekTo`) a correção precisa.
- Se `setPlaybackRate` é obedecido (caixa "Experimental"; contador "velocidade ignorada").
- Erros 101/150 (embed recusado) e `onAutoplayBlocked`.
- Comportamento com a aba em segundo plano: só observar e anotar.

## Estado

Implementado, **não medido**: o ambiente de nuvem onde foi escrito não alcança youtube.com.
A primeira medição precisa ser feita no seu computador.
