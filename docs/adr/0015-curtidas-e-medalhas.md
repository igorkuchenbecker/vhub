# ADR 0015: Curtidas recebidas e medalhas

- Status: PROPOSTA (o Igor pediu em 2026-12-16: "obrigatoriamente deve ter um ranking de curtidas
  recebidas", com medalhas "10, 50, 100, 500, 1000, 5000 e por aí vai"; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-16
- Número 0014 ficou para o PR das salas que sobrevivem ao reinício.

## Decisão

- **Curtida** = woot de outra pessoa numa faixa sua. Conta para o DJ da faixa e, na vez da sala, para
  quem pediu. O próprio woot não conta. Sem teto diário (o teto do XP de woots, ADR 0010, continua).
- **Guardada no perfil que dura** (`profiles.likes`) e anotada em `like_events` para a semana (apagada
  depois de 15 dias). Sem perfil salvo, a curtida vale só na sessão.
- **Medalhas** fixas em `shared/medals.ts`: 10, 50, 100, 500, 1 mil, 5 mil, 10 mil, 50 mil… (1 e 5 vezes
  cada potência de 10). A pessoa mostra a maior que alcançou: na aba Pessoas, no ranking e numa linha
  "🏅 Fulano ganhou a medalha de 100 curtidas!" que toda a sala vê. Cores por faixa: bronze (10–50),
  prata (100–500), ouro (1 mil–5 mil), diamante (10 mil+).
- **Ranking:** aba nova **Curtidas** (total desde sempre). **DJ da semana** passa a contar curtidas da
  semana, e não mais XP de woots, que tinha teto e confundia.
- Medalha não dá ponto, item nem vantagem.

## Riscos

- Mesmos do ADR 0013 (nome visível para o servidor todo; políticas do YouTube e do Spotify): a curtida
  vem de outra pessoa votar, não de assistir, e não vira prêmio.
- Grupos podem combinar curtidas entre si. Com salas por convite, aceito por ora.
