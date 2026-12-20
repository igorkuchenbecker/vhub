# AGENTS.md

Regras para agentes de IA (e pessoas) que trabalham no vhub. Resumo operacional do MASTER PROMPT
do projeto; em caso de dúvida, pergunte ao Igor.

## Fase atual

**Implementation (Modo 04)**: protótipo em `app/`, em 4 PRs (regras da sala; cliente e cena;
reprodução local e YouTube; sala de live com YouTube e Twitch), mais o Spotify na conta de cada pessoa
([ADR 0007](docs/adr/0007-spotify-na-conta-de-cada-pessoa.md)). Sem hospedagem nem contas com e-mail; o único banco é o SQLite dos perfis anônimos
([ADR 0011](docs/adr/0011-perfil-que-dura.md)), que também guarda as salas entre reinícios
([ADR 0014](docs/adr/0014-sala-que-sobrevive-ao-reinicio.md));
dependências novas exigem autorização. Produto: `docs/PRODUCT.md`. Arquitetura:
`docs/ARCHITECTURE.md`. Decisões: `docs/adr/`. Os PoCs descartáveis seguem em `poc/` só como referência.

## Princípios

1. **Verdade acima de velocidade.** Não invente APIs, termos, números ou resultados. Classifique
   afirmações: FATO VERIFICADO (com fonte e data), HIPÓTESE, PROPOSTA, DECISÃO APROVADA,
   RESTRIÇÃO, RISCO, PENDÊNCIA, RESULTADO VALIDADO (só com teste realmente executado).
2. **Consenso antes da implementação.** Criar ou mudar arquivos, instalar dependências, mudar
   arquitetura, publicar ou provisionar exige autorização explícita do Igor. Dentro de um escopo
   autorizado, não peça aprovação para cada passo; fora dele, apresente antes.
3. **Simplicidade com propósito.** Nada de microsserviços, filas ou bancos especiais sem necessidade
   demonstrada.
4. **Qualidade desde a origem:** segurança, acessibilidade, privacidade, testes e documentação
   proporcionais à fase.
5. **Possibilidade técnica não é permissão contratual.** Nunca contorne termos de provedores
   (Spotify, YouTube, SoundCloud etc.). Nada de retransmitir ou hospedar áudio de terceiros.

## Decisões aprovadas

**A partir de 2026-12-20, não acrescente linhas nesta tabela.** Cada decisão nova fica só no ADR do
próprio PR (`docs/adr/NNNN-nome.md`, um arquivo novo por PR), e a pasta `docs/adr/` é a lista. Assim
PRs abertos ao mesmo tempo não brigam pela última linha da tabela (ver "Como trabalhar aqui").

| Data | Decisão |
| --- | --- |
| 2026-12-12 | Passar de Discovery para Technical Research com três PoCs descartáveis. |
| 2026-12-12 | O repositório `igorkuchenbecker/vhub` é a fonte de verdade do projeto. |
| 2026-12-12 | Passar para Product & Architecture Design (só documentos). |
| 2026-12-12 | A música entra na sala por rodízio de DJs ([ADR 0004](docs/adr/0004-rodizio-de-djs.md)). |
| 2026-12-12 | Código sob AGPL-3.0-only ([ADR 0005](docs/adr/0005-licenca-agpl.md)). |
| 2026-12-12 | Modo 04 autorizado: protótipo com sala de música e sala de live; servidor em TypeScript no Node 22. |
| 2026-12-12 | Abrir para testes por túnel rápido da Cloudflare a partir do PC do Igor (sem conta, temporário), com a Twitch desligada no modo público. |
| 2026-12-13 | Igor pediu tocar playlists do Spotify, com cada pessoa conectando a própria conta ([ADR 0007](docs/adr/0007-spotify-na-conta-de-cada-pessoa.md), PROPOSTA até o merge). |
| 2026-12-15 | Igor pediu fila colaborativa com votos e reações ao vivo nos bichos; os pedidos entram no rodízio como a vez da sala ([ADR 0008](docs/adr/0008-pedidos-da-sala.md), PROPOSTA até o merge). |
| 2026-12-16 | Igor autorizou a Fase 1 (votação para pular com botão próprio e pausa da sala só pelo dono, [ADR 0009](docs/adr/0009-votacao-pular-e-pausa-da-sala.md), PROPOSTA até o merge) e definiu direção para as próximas fases (chave anônima + SQLite, loja só com pontos, ranking semanal e todos os tempos). |
| 2026-12-16 | Igor pediu XP por tempo na sala, não por tempo vendo o vídeo; primeiro só da sessão, para testar, e depois perfil persistente com SQLite antes do XP guardado ([ADR 0010](docs/adr/0010-xp-por-tempo-na-sala.md), PROPOSTA até o merge). |
| 2026-12-16 | Igor escolheu perfil persistente antes do XP guardado: chave anônima e SQLite via `node:sqlite` ([ADR 0011](docs/adr/0011-perfil-que-dura.md), PROPOSTA até o merge). |
| 2026-12-16 | Igor pediu cosméticos com slots, loja, placar e ranking: loja com pontos do XP, preço fixo, sem dinheiro real ([ADR 0012](docs/adr/0012-cosmeticos-e-loja.md), PROPOSTA até o merge). |
| 2026-12-16 | Placar da noite por sala e ranking do servidor (semana, DJ da semana, todos os tempos), com opção de ficar de fora e sem prêmio por posição ([ADR 0013](docs/adr/0013-placar-e-ranking.md), PROPOSTA até o merge). |
| 2026-12-16 | Igor pediu que a sala sobreviva ao reinício do servidor: salas guardadas no mesmo SQLite, reconexão automática no mesmo link ([ADR 0014](docs/adr/0014-sala-que-sobrevive-ao-reinicio.md), PROPOSTA até o merge). |
| 2026-12-16 | Igor pediu ranking obrigatório de curtidas recebidas com medalhas fixas 10, 50, 100, 500, 1000, 5000…: curtida = woot de outra pessoa na faixa (DJ ou pedido), guardada no perfil; DJ da semana passa a contar curtidas ([ADR 0015](docs/adr/0015-curtidas-e-medalhas.md), PROPOSTA até o merge). |
| 2026-12-20 | Igor pediu a sala em visão isométrica (pixel art, piso de ladrilhos, andar até onde clicar) junto com móveis comprados na loja, colocados na sala e onde dá para sentar; inventário de móveis no SQLite dos perfis, transferível entre perfis ([ADR 0016](docs/adr/0016-sala-isometrica-e-moveis.md), PROPOSTA até o merge). |
| 2026-12-20 | Igor pediu gestos (dançar, acenar, sentar) e perfil ao clicar no bicho de alguém ([ADR 0017](docs/adr/0017-gestos-e-perfil-ao-clicar.md), PROPOSTA até o merge). |
| 2026-12-20 | Igor pediu quarto próprio com lista de salas abertas: um quarto por perfil salvo, mesmo link sempre, sala só entra na lista se o dono marcar ([ADR 0018](docs/adr/0018-quarto-proprio-e-salas-abertas.md), PROPOSTA até o merge). |
| 2026-12-20 | Igor pediu trocas de cosméticos e móveis entre pessoas: só itens (sem pontos), os dois confirmam, mudar a oferta desfaz as confirmações; móveis depois do ADR 0016 ([ADR 0019](docs/adr/0019-trocas.md), PROPOSTA até o merge). |

Pendências abertas: resposta da Kick sobre os termos (Kick fora até lá); leitura do Twitch Developer
Agreement antes de ligar a Twitch em qualquer endereço público (o texto não carregou para o agente;
no `npm run public` ela fica desligada); rodada local do
Igor (YouTube e Twitch não abrem na nuvem); leitura literal da seção III.F das YouTube Developer Policies e revisão da Spotify Developer Policy antes da Fase 5 (XP por tempo ativo na sala, nunca por tempo vendo o vídeo, [ADR 0010](docs/adr/0010-xp-por-tempo-na-sala.md)); decisão de hospedagem 24 h antes da Fase 4.

## Como trabalhar aqui

- Mudanças por branch e pull request; nunca direto na `main`.
- **Documentação sem conflito entre PRs:** decisão nova vai num ADR novo (não na tabela acima); guia de
  um recurso novo vai num arquivo novo em `app/docs/recursos/` (não numa seção nova do `app/README.md`).
  Edite os arquivos compartilhados (`AGENTS.md`, `app/README.md`) só para corrigir o que ficou errado.
  O `.gitattributes` junta as duas versões desses arquivos num merge local (`merge=union`); o botão de
  merge do GitHub não usa isso, então quem abre PR depois faz `git merge origin/main` antes.
- Antes de concluir algo: `cd app && npm test && npm run typecheck` (e o mesmo em `poc/` se mexer lá).
- Arte, músicas, fontes e imagens precisam de licença registrada. A licença do código não cobre conteúdo.
- Referências visuais de terceiros (ex.: capturas do plug.dj) são só inspiração e não entram no repositório.
- Ao final de uma atividade relevante, registre o checkpoint: fase, o que foi feito, testes
  executados, riscos e próximo passo.

## Design

- Use [Impeccable](.agents/skills/impeccable/SKILL.md) em `app/web/` para criticar a interface
  (`$impeccable critique`) ou revisar acessibilidade e responsividade (`$impeccable audit`).
  `PRODUCT.md` na raiz aponta para [docs/PRODUCT.md](docs/PRODUCT.md), a referência de visão
  e direção de arte. Para comportamento implementado, consulte também `app/README.md` e os ADRs.
  Cópia da versão [4.13.8](https://github.com/pbakaus/impeccable/tree/246123e2cff965b81ae1faafcacd793fb3fea470).
- Use [Create Game Assets](.agents/skills/create-game-assets/SKILL.md) ao criar famílias de
  avatares, elementos da pista ou ícones próprios. Verifique silhueta e legibilidade no tamanho
  em que o asset aparece na sala e registre a licença. Cópia do
  [awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/tree/38c4a0267b7fc7e454a53186992ba30d209f04ac/skills/disciplines/create-game-assets).
- Para discutir o valor e o risco de chat, reações e moderação, a
  [Social Satisfaction Matrix](https://github.com/Stanestane/game-design-skills-bundle/tree/1868c5635d1937f599ebc918904533e69a194039/game-design-social-satisfaction-matrix)
  é uma referência externa sob PolyForm Noncommercial 1.0.0.
