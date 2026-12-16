# ADR 0013: Placar da noite e ranking

- Status: PROPOSTA (o Igor pediu em 2026-12-16 "cosméticos com slots, placar, loja e ranking"; vira
  DECISÃO APROVADA com o merge do PR)
- Data: 2026-12-16
- Plano completo: [XP, ranking, votação e loja](https://claude.ai/artifact/LWaYie3tzzRVqwn6HJm5Rc)

## Decisão

- **Placar da noite**, na aba Pessoas: as 5 pessoas da sala com mais XP ganho nesta sala
  (`Member.roomXp`) e os woots que as faixas delas receberam (`Member.woots`). Fica só na memória da
  sala; some quando a sala fecha. Vale também sem perfil salvo.
- **Ranking**, no botão Ranking ao lado da Loja, com três abas:
  - **Semana:** XP ganho desde segunda 0h de Brasília (UTC−3).
  - **DJ da semana:** só o XP vindo de woots nas faixas da pessoa, na mesma semana.
  - **Todos os tempos:** XP total do perfil.
- **Dados:** cada ganho de XP guardado no perfil vira uma linha em `xp_events` (perfil, quantia, motivo,
  hora). Linhas com mais de 15 dias são apagadas. Apagar o perfil apaga as linhas dele.
- **Quem aparece:** só perfis salvos que já têm nome e bicho. Quem marcar "Não mostrar meu perfil no
  ranking" (`profiles.hidden`) sai das três listas. A resposta mostra nome, bicho, cores e cosméticos,
  nunca o id do perfil de outra pessoa.
- **Acesso:** `POST /api/ranking` exige a chave do próprio perfil, com o mesmo limite de 20 por minuto
  por IP da loja. O ranking é do servidor inteiro (todas as salas), não de uma sala.
- **Sem prêmio por posição:** o ranking só mostra. Nada de pontos, itens ou vantagem por ficar no topo.

## Riscos

- Privacidade: o nome aparece para qualquer pessoa com perfil no mesmo servidor, inclusive de outras
  salas. Hoje o servidor é o do Igor, aberto por convite; ao abrir para mais gente, avaliar começar com
  "fora do ranking" marcado.
- Política do YouTube III.F (incentivo por engajar) e do Spotify III.2 (jogos): o ranking conta o mesmo
  XP social do [ADR 0010](0010-xp-por-tempo-na-sala.md), nunca tempo assistindo, e não dá prêmio.
- Empate: ordem pelo id do perfil, estável mas arbitrária.
