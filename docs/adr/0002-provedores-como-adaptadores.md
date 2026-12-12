# ADR 0002: Provedores de mídia como adaptadores no cliente

- Status: PROPOSTA
- Data: 2026-12-12

## Contexto

O Igor quer tocar conteúdo de várias plataformas oficiais (Spotify, YouTube, SoundCloud, Deezer...)
e assistir lives (Twitch, Kick, YouTube). Cada uma tem API, termos e limites diferentes.

FATOS VERIFICADOS (2026-12-12, ver `docs/research/2026-12-12-discovery.md`):

- Spotify: modo de desenvolvimento limitado a 5 usuários Premium; a política proíbe tocar uma
  fonte para vários ouvintes simultâneos e proíbe uso em jogos.
- YouTube: player visível (mínimo 200×200), sem sobreposição, sem separar o áudio nem tocar em
  segundo plano.
- SoundCloud: chave de API exige Artist Pro; os termos proíbem app de "webcasting radio".
- Deezer: criação de apps novos suspensa (relato da comunidade, 09/06/2026, sem confirmação oficial).

## Decisão proposta

Cada provedor é um **adaptador no cliente** com uma interface comum (carregar, tocar, pausar,
posição, buscar quando houver). O servidor só sincroniza **metadados e comandos** (qual item, quando
começou). Cada pessoa toca no próprio player, com a própria conta quando o provedor exigir.
O vhub nunca retransmite, grava ou hospeda áudio ou vídeo de terceiros.

Ordem: provedor local (arquivos de licença aberta) e YouTube primeiro; Spotify como terceiro
adaptador, limitado ao modo de desenvolvimento; Twitch e Kick só em salas de live (ADR 0006).
Um provedor por sala no protótipo.

## Alternativas consideradas

- **Servidor retransmite o áudio:** RESTRIÇÃO, viola os termos de todos os provedores citados.
- **Só um provedor:** mais simples, mas contraria a preferência do Igor.

## Consequências

- Sincronia depende do que cada player expõe (Spotify e YouTube aceitam seek; lives não).
- Cada adaptador precisa da própria revisão de termos antes de entrar.

## Critério de reconsideração

Mudança nos termos ou nas quotas de qualquer provedor; resposta formal de um provedor sobre
salas sincronizadas.
