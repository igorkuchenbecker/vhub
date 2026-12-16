# ADR 0009: Votação para pular faixa e pausa da sala pelo dono

- Status: PROPOSTA (o Igor autorizou a Fase 1 em 2026-12-16 com botão próprio de votação para pular e pausa da sala exclusiva do dono; vira DECISÃO APROVADA com o merge do PR)
- Data: 2026-12-16

## Contexto

Até aqui, o botão **Meh** registrava apenas opinião sobre a faixa e só o DJ atual, quem pediu a faixa ou a moderação podiam pular (`skip`). Além disso, só existia pausa individual ("pausar só para mim"), enquanto o relógio da sala seguia correndo. Ao revisar o plano de evoluções, o Igor autorizou a Fase 1 dentro do Modo 04 escolhendo botão próprio de votação para pular e pausa da sala exclusiva do dono.

## Decisão

### Votação para pular (`vote-skip`)
- Um botão próprio **Pular** fica separado do **Meh**: o `meh` segue apenas como reação/opinião e nunca derruba uma faixa sozinho.
- Vale para sala de música, tanto para faixas de DJ quanto para pedidos da sala (`djId = "sala"`). Não existe em sala de live.
- A faixa pula quando os votos atingem **ao mesmo tempo** o mínimo absoluto (padrão **3**) e a fração dos ouvintes ativos (padrão **50%**). Ouvintes ativos são membros conectados com `status === "listening"`; membros ausentes (`away`) ou que não conseguem tocar (`cant-play`) não contam no denominador e não votam.
- Para evitar perseguição ou voto imediato de recém-chegados:
  - a votação só abre após os primeiros **15 s** da faixa (`SKIP_VOTE_DELAY_MS`);
  - quem entrou na sala há menos de **1 min** ainda não vota (`SKIP_VOTE_JOIN_AGE_MS`, usando `Member.joinedAt`, preservado na reconexão).
- O voto funciona como liga/desliga; quem desconecta ou muda de status para `away` / `cant-play` tem seu voto removido.
- O dono da sala (`role === "owner"`) pode ligar/desligar a votação e ajustar o limiar (30%–100%, mínimo de 2–10 votos via `set-skip-vote`). Dono e moderação veem quem votou. DJ da vez, quem pediu e moderação continuam podendo usar o `skip` direto.

### Pausa da sala pelo dono (`pause-room`)
- Apenas o **dono da sala** (`role === "owner"`) pode pausar e retomar a reprodução da sala de música.
- Ao pausar, o servidor grava `Playback.paused = { at, position, until, by }`, congelando `expectedPosition` em `position`. Ao retomar (pelo dono, ao fim do prazo máximo de **5 min** em `MAX_PAUSE_MS`, ou se o dono sair em definitivo), o servidor recalcula `startedAt = now - position` para que todos retomem juntos no mesmo ponto.
- Funciona com faixa local, YouTube e Spotify; a pausa individual ("pausar só para mim") continua existindo de forma independente. Não existe em sala de live.

## Alternativas consideradas

- **Usar o `meh` para pular:** misturaria feedback negativo com remoção forçada do DJ.
- **Pausa por votação ou liberada ao DJ da vez:** mais complexa ou sujeita a interrupções fora do controle do dono; o Igor optou por restringir a pausa da sala ao dono.

## Consequências

- `Member` recebe `joinedAt: number`; `Playback` recebe `paused?: PlaybackPause`; `RoomState` recebe `skipVotes: string[]` e `skipVote: SkipVoteSettings`.
- Entram três ações no protocolo: `vote-skip`, `set-skip-vote` e `pause-room`, mantendo `PROTOCOL_VERSION = 1` (cliente e servidor saem do mesmo repositório).

## Reversibilidade e reconsideração

Alta. Todo o estado permanece em memória no servidor e os limites de votação são configuráveis em runtime pelo dono da sala.
