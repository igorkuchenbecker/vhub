# ARCHITECTURE.md

Status: **PROPOSTA** (Modo 03). Base: os PoCs em `poc/` e os resultados em
`docs/research/poc-results.md`. Decisões estruturais ficam em `docs/adr/`.

## Visão geral

```text
Navegador de cada pessoa                     Servidor (monólito modular, Node + TypeScript)
┌─────────────────────────────┐   WebSocket  ┌──────────────────────────────────────┐
│ Cena da sala (HTML/SVG)     │◄────────────►│ Salas e participantes                │
│ Relógio e sincronia         │ protocolo v1 │ Reprodução e rodízio de DJs (crítico)│
│ Adaptadores de provedor     │              │ Presença e espaço                    │
│  local · YouTube · Twitch · │              │ Mensagens e moderação                │
│  Kick                       │              └──────────────┬───────────────────────┘
└──────────────┬──────────────┘                             │
               │ player oficial, visível                    ▼
               ▼                                   Estado em memória + SQLite (ADR 0014)
   YouTube / Twitch / Kick (embed)
```

O servidor guarda a verdade da sala. Cada navegador desenha a cena, estima o relógio do servidor e toca
no próprio player oficial. **Nenhum áudio ou vídeo de terceiros passa pelo servidor.**

## Domínios

| Domínio | Responsabilidade | No protótipo |
| --- | --- | --- |
| Salas e participantes (Rooms, Membership, Identity) | Link da sala, tipo (música ou live), identidade de sessão, papéis (dono, moderador) | Sim, sem contas |
| Reprodução e rodízio (Playback, Queue) | Estado autoritativo, versão, fila de DJs, lista de cada DJ, votos | Sim |
| Presença e espaço (Presence) | Estados, reconexão com período de graça, destinos validados | Sim |
| Mensagens e moderação (Messaging, Moderation) | Chat, reações, expulsar, silenciar, limites de frequência | Sim, mínimo |
| Provedores (Providers) | Adaptadores no cliente: local, YouTube, Twitch, Kick | Sim, no cliente |
| Perfis (Profiles) | Personagem persistente, preferências | Sim, chave anônima e SQLite ([ADR 0011](adr/0011-perfil-que-dura.md)) |

Cada domínio é um módulo com fronteira clara dentro de um único processo. Separar em serviços só com
evidência de necessidade.

## Protocolo

JSON sobre WebSocket, com versão (`PROTOCOL_VERSION`). Regras herdadas do PoC 1
([ADR 0001](adr/0001-servidor-autoritativo.md)):

- Todo comando que muda a sala carrega `id` (idempotência) e `baseVersion` (rejeita estado velho).
- O servidor responde com o estado completo; o cliente nunca aceita um estado mais velho que o atual.
- Reconexão: o cliente pede o estado completo, não reaplica o que perdeu.
- Falha individual ("não consigo tocar") é estado do participante, nunca comando da sala.
- Posição no espaço é "perdível": a última vence. Música e fila não.

## Sincronia

- Sala de música: posição esperada = relógio do servidor − instante de início. O cliente corrige com
  velocidade (desvios pequenos) ou salto (> 200 ms). No YouTube, só salto. Próximo passo medido nos PoCs:
  compensar a latência de início de faixa.
- Sala de live: o servidor sincroniza qual canal está no telão. Cada pessoa vê o ao vivo com a latência
  do próprio player; Twitch e Kick não expõem a posição de uma transmissão ao vivo
  ([ADR 0006](adr/0006-salas-de-live.md)).

## Provedores

Ver [ADR 0002](adr/0002-provedores-como-adaptadores.md). Resumo: local e YouTube primeiro; um provedor
por sala; Spotify limitado a 5 contas Premium no modo de desenvolvimento; Deezer fora até a criação de
apps reabrir; Twitch e Kick só nas salas de live.

## Cena

HTML/SVG, sem canvas no protótipo ([ADR 0003](adr/0003-cena-em-svg.md)). Profundidade por y,
estados visuais por classe, lista em texto paralela para leitor de tela.

## Segurança e privacidade (protótipo)

- Texto de usuário sempre como texto (`textContent`), nunca HTML.
- Servidor valida tudo que chega: tamanhos, enums, faixas, destinos; mensagens até 16 KB.
- Limite de frequência por conexão para chat, movimento e reações.
- Sem contas com e-mail. O único dado guardado além da sessão é o perfil anônimo (nome, bicho, XP),
  com o segredo só em hash, apagável pela própria pessoa ([ADR 0011](adr/0011-perfil-que-dura.md)).
- Embeds só em HTTPS (exigência da Twitch), com o player visível e sem sobreposição.

## Em aberto

Hospedagem do protótipo, linguagem do servidor no produto (TypeScript até evidência contrária),
persistência para o MVP, revisão jurídica antes de uso público.
