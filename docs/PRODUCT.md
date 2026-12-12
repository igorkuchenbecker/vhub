# PRODUCT.md

Status: **Product & Architecture Design** (Modo 03). Nada aqui é código; o que não estiver marcado como
DECISÃO APROVADA é proposta. Histórico e evidências: `docs/research/`.

## Visão

O vhub é uma sala de estar virtual com trilha sonora compartilhada: amigos ou desconhecidos entram por
um link, viram personagens numa pista, ouvem e assistem a mesma coisa ao mesmo tempo e conversam se
quiserem. A música é o pretexto; a presença é o produto.

## North Star

> Alguém recebe um link, entra numa sala onde outras pessoas já estão ouvindo, entende na hora quem está
> ali e o que está tocando, e acompanha a reprodução sem interromper ninguém.

## Decisões de produto aprovadas

| Data | Decisão | Registro |
| --- | --- | --- |
| 2026-12-12 | A música entra na sala por **rodízio de DJs** | [ADR 0004](adr/0004-rodizio-de-djs.md) |
| 2026-12-12 | O código é licenciado sob **AGPLv3** | [ADR 0005](adr/0005-licenca-agpl.md) |

Preferências do Igor registradas no Discovery: várias plataformas oficiais de streaming; interface
lúdica com personagens que andam livremente; produto público, para qualquer pessoa com o link.

## Tipos de sala (PROPOSTA)

| Tipo | O que a sala compartilha | Quem escolhe o conteúdo | Sincronia |
| --- | --- | --- | --- |
| **Música** | Faixa atual e posição | Rodízio de DJs | Posição sincronizada pelo servidor (metas abaixo) |
| **Live** | Qual canal ao vivo está no telão (Twitch, Kick ou YouTube) | Dono da sala ou quem ele autorizar | Cada pessoa vê o ao vivo no próprio player; o servidor não controla a posição (ver [ADR 0006](adr/0006-salas-de-live.md)) |

## Jornada principal

1. Abre o link e, antes de qualquer som, vê a sala: quem está, o que passa no telão, quem é o DJ.
2. Escolhe nome, personagem e cor em menos de 30 segundos, sem cadastro.
3. Toca em "Entrar": som e vídeo começam no ponto em que a sala está.
4. Anda pela pista, vota, reage, conversa, ou só fica parado ouvindo.
5. Se quiser, entra na fila de DJs e, na sua vez, sobe na cabine com uma faixa da própria lista.
6. Se cair, volta para o mesmo lugar e o mesmo ponto.

## Requisitos funcionais do protótipo

- Sala por link; nome, personagem, cor e acessório, sem conta.
- Presença com estados: ouvindo, ausente, caiu, não consegue tocar.
- Sala de música com dois provedores: faixas abertas (local) e YouTube no telão.
- Rodízio de DJs: entrar e sair da fila de DJs, lista pessoal de faixas, uma faixa por vez.
- Votos "Curti!" e "Meh" por faixa e reações rápidas.
- Movimento livre na pista; chat de texto.
- Sala de live com um canal no telão (Twitch, Kick ou YouTube), chat e presença.
- Moderação mínima: expulsar, silenciar, gerar um link novo, limite de frequência por pessoa.

## Requisitos não funcionais (metas HIPÓTESE, vindas dos PoCs)

| Medida | Meta inicial |
| --- | --- |
| Tempo até entrar (link aberto até ouvir) | < 30 s, com escolha de personagem |
| Desvio de sincronia p95, faixas locais | < 50 ms |
| Desvio de sincronia p95, YouTube | < 250 ms |
| Volta depois de queda | < 2 s depois de reconectar |
| Sala com 30 personagens no celular | ≥ 30 quadros/s |
| Acessibilidade | Tudo da cena também em texto; teclado; "reduzir movimento" |
| Privacidade | Sem e-mail, sem conta; nada guardado além da sessão |

## Fora do protótipo

Contas e perfis persistentes, amizades e feed, recomendação, pontos, fãs e rankings, Spotify como
provedor principal (limite de 5 contas no modo de desenvolvimento), Deezer (criação de apps suspensa),
apps nativos, voz e vídeo entre participantes, monetização.

## Direção de arte

Noite azul com neon verde e coral, pista dentro de uma moldura de TV, telão e cabine de DJ, personagens
fofos e variados com fones, chat lateral, fila embaixo. Inspirada em duas referências do Igor (uma
ilustração neon e uma sala do plug.dj de 2012); nenhuma arte, personagem ou marca de terceiros entra no
projeto. A arte final é trabalho de MVP.
