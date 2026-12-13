# ADR 0007: Spotify na sala de música, na conta de cada pessoa

- Status: PROPOSTA (o Igor pediu a opção em 2026-12-13, "nem que o usuário tenha que conectar a conta";
  vira DECISÃO APROVADA com o merge do PR)
- Data: 2026-12-13

## Contexto

O Igor quer tocar playlists do Spotify numa sala de música. O vhub não pode retransmitir áudio
(AGENTS.md, princípio 5), então a única forma é cada pessoa tocar na própria conta.

FATOS VERIFICADOS (documentação do Spotify, lida em 2026-12-13):

- **Tier Personal** (o antigo Development Mode, renomeado no changelog de dezembro de 2026): para hobby,
  aprendizado e uso não comercial. Desde fevereiro de 2026: o dono do app precisa de Premium, cada
  desenvolvedor tem um só Client ID nesse tier e cada Client ID aceita **até 5 usuários autorizados**
  (cadastrados no Dashboard). Fonte: blog "Update on Developer Access and Platform Security" (06/02/2026)
  e changelog de dezembro de 2026.
- **Web Playback SDK**: exige **Spotify Premium** (evento `account_error` sem Premium); roda em Chrome,
  Firefox, Safari e Edge; no iOS a reprodução não começa sozinha; uso comercial só com aprovação.
- **Redirect URI**: HTTPS, ou `http://127.0.0.1:PORTA` (loopback). `localhost` não é aceito. Com PKCE,
  qualquer porta em 127.0.0.1 vale se o caminho bater com o cadastrado.
- **Playlists**: desde fevereiro de 2026 os itens vêm de `GET /playlists/{id}/items` (campo `item`); em
  dezembro de 2026 voltou a ser possível ler playlists acessíveis que não são da pessoa.
- **Developer Policy**: III.4 proíbe "non-interactive internet webcasting", com o exemplo "an application
  which plays content from a single source to several simultaneous listeners"; II.5 exige capa e
  metadados durante a reprodução; II.4.2 exige link de volta ao Spotify; III.2 proíbe jogos.

## Decisão proposta

- Cada pessoa conecta a própria conta (Authorization Code com **PKCE**, direto do navegador; o vhub
  não tem client secret e o servidor nunca vê tokens). O servidor só expõe o Client ID (`SPOTIFY_CLIENT_ID`).
- Cada pessoa toca no **Web Playback SDK**, um aparelho "vhub" na própria conta Premium. O servidor
  sincroniza só **qual faixa e desde quando** (o mesmo `Playback` dos outros provedores). O cliente
  manda o SDK tocar a faixa na posição da sala e corrige o desvio por salto (sem controle de velocidade).
- O DJ põe faixas na lista colando um link de playlist, álbum ou faixa, ou escolhendo uma das suas
  playlists. Título, artistas, capa e duração vêm da Web API com o token do DJ.
- Todo mundo vê a capa, o nome, os artistas e o link "Ouvir no Spotify" no telão, com ou sem conta.
  Quem não tem Premium conectado fica "não consegue tocar" e a sala segue.

## Riscos e pendências

- RISCO: o Spotify pode entender a escuta sincronizada como fora da III.4, mesmo sem fonte única (cada
  pessoa ouve no próprio Premium, por ação própria). Manter no tier Personal, sem fins comerciais, e
  perguntar ao Spotify antes de qualquer abertura maior.
- RISCO: a III.2 proíbe jogos. O vhub é uma sala social com personagens, não um jogo, mas a direção
  "quase um joguinho" precisa evitar mecânicas de jogo ligadas às faixas do Spotify.
- RESTRIÇÃO: até 5 contas no tier Personal, todas Premium e cadastradas no Dashboard. Para mais gente,
  só o tier Business (empresa registrada), fora do escopo.
- PENDÊNCIA: a atribuição usa texto ("Música do Spotify" e "Ouvir no Spotify"); as Branding Guidelines
  pedem as marcas oficiais (logo), que precisam entrar com a licença registrada.
- PENDÊNCIA: tokens ficam no `localStorage` do navegador (risco se houver XSS); aceitável no protótipo.
- HIPÓTESE: a precisão da posição do SDK permite ficar dentro de ~400 ms entre pessoas. Não medido:
  na nuvem os servidores do Spotify não abrem; o teste foi feito com um SDK simulado.
