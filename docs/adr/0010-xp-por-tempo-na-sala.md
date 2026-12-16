# ADR 0010: XP por tempo na sala, primeiro só da sessão

- Status: PROPOSTA (o Igor pediu em 2026-12-16 "dar xp por tempo na sala e não por tempo vendo o
  vídeo em si", escolheu fazer o perfil persistente antes do XP definitivo e pediu o XP da sessão para
  testar já; vira DECISÃO APROVADA com o merge do PR)
- Data: 2026-12-16
- Plano completo: [XP, ranking, votação e loja](https://claude.ai/artifact/LWaYie3tzzRVqwn6HJm5Rc)

## Contexto

Um amigo do Igor sugeriu XP, níveis, ranking e uma loja de cosméticos. Duas regras de provedores pesam
no desenho (RISCO, interpretação nossa, não revisão jurídica):

- Spotify Developer Policy, seção III, item 2: "Do not create a game, including trivia quizzes."
- YouTube API Services Developer Policies, seção III.F: não oferecer incentivos ou recompensas por
  engajar com o conteúdo (lido em resumo; conferir o texto literal antes do XP definitivo).

O vhub ainda não tem contas nem banco, então nada sobrevive a sair da sala.

## Decisão

- O XP de tempo conta **tempo na sala com atividade**: +2 a cada 5 min, só com 2+ pessoas conectadas e
  se a pessoa falou, reagiu, votou, pediu ou andou nos últimos 10 min (entrar também conta). Quem está
  ausente não ganha. Conta igual com ou sem vídeo tocando; o servidor nunca olha o player.
- O resto do XP vem do que os outros fazem por você: +5 por woot de outra pessoa na faixa que você
  tocou como DJ (o próprio woot não conta), +10 quando um pedido seu toca (até 3 por hora).
- Tetos por dia (Brasília): 120 de tempo, 300 no total.
- Nível: subir do nível n custa 50 × n^1,5 XP, arredondado.
- Só o servidor dá XP (`server/xp.ts`); o cliente só mostra. `Member` ganha `xp`, e a mensagem `xp`
  avisa só quem ganhou.
- **Guardado no perfil que dura** ([ADR 0011](0011-perfil-que-dura.md)): total e tetos do dia são
  salvos a cada ganho e restaurados ao entrar numa sala. Sem perfil salvo, ou com o mesmo perfil em
  outra aba ao mesmo tempo, o XP vale só pela sessão. (A primeira versão, PR #28, era só da sessão.)
- `VHUB_XP_RAPIDO=1` encurta os tempos em 30× para testar.

## Alternativas consideradas

- **XP por tempo vendo o vídeo ou por faixa tocada:** é o que as políticas restringem, e uma aba
  esquecida farmaria sozinha.
- **Esperar o perfil persistente para mostrar qualquer XP:** o Igor quis testar já.
- **XP no navegador (localStorage):** qualquer um editaria no console.

## Reversibilidade e reconsideração

Alta: o XP da sessão não guarda nada. Os números são para calibrar com uso real. Antes do XP
definitivo, reler as duas políticas inteiras.
