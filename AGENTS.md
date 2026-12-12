# AGENTS.md

Regras para agentes de IA (e pessoas) que trabalham no vhub. Resumo operacional do MASTER PROMPT
do projeto; em caso de dúvida, pergunte ao Igor.

## Fase atual

**Product & Architecture Design** (só documentos). Produto: `docs/PRODUCT.md`. Arquitetura:
`docs/ARCHITECTURE.md`. Decisões: `docs/adr/`. Os PoCs descartáveis seguem em `poc/`; não há código
de produto. Discovery: `docs/research/2026-12-12-discovery.md`. PoCs: `docs/research/poc-results.md`.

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

| Data | Decisão |
| --- | --- |
| 2026-12-12 | Passar de Discovery para Technical Research com três PoCs descartáveis. |
| 2026-12-12 | O repositório `igorkuchenbecker/vhub` é a fonte de verdade do projeto. |
| 2026-12-12 | Passar para Product & Architecture Design (só documentos). |
| 2026-12-12 | A música entra na sala por rodízio de DJs ([ADR 0004](docs/adr/0004-rodizio-de-djs.md)). |
| 2026-12-12 | Código sob AGPL-3.0-only ([ADR 0005](docs/adr/0005-licenca-agpl.md)). |

Pendências abertas: linguagem do servidor do produto; formato das salas de live
([ADR 0006](docs/adr/0006-salas-de-live.md), pedido do Igor, ainda PROPOSTA).

## Como trabalhar aqui

- Mudanças por branch e pull request; nunca direto na `main`.
- Antes de concluir algo: `cd poc && npm test && npm run typecheck`.
- Arte, músicas, fontes e imagens precisam de licença registrada. A licença do código não cobre conteúdo.
- Referências visuais de terceiros (ex.: capturas do plug.dj) são só inspiração e não entram no repositório.
- Ao final de uma atividade relevante, registre o checkpoint: fase, o que foi feito, testes
  executados, riscos e próximo passo.
