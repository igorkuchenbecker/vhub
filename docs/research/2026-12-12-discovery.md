# Hub social de música: Discovery inicial

12/12/2026 · Igor

> Cópia em markdown do documento de Discovery, para o repositório ser a fonte de verdade. Status: Discovery concluído; nada aqui é decisão aprovada, exceto o que estiver marcado como tal.

Estamos em **Discovery Mode**. Nada neste documento é decisão: é leitura da visão, hipóteses e propostas para discutirmos. Nenhum arquivo, repositório ou dependência foi criado.

Cada afirmação relevante leva uma etiqueta: **FATO VERIFICADO** (fonte oficial aberta em 12/12/2026), **HIPÓTESE**, **PROPOSTA**, **RESTRIÇÃO**, **RISCO** ou **PENDÊNCIA**. Nenhum teste foi executado, então não há RESULTADO VALIDADO aqui.

### Direções do Igor (12/12/2026)

- **PREFERÊNCIA:** o produto deve tocar música das plataformas oficiais de streaming: Spotify, Deezer, SoundCloud, YouTube e outras. O Spotify não está descartado.
- **PREFERÊNCIA:** a interface ideal é interativa, quase um "joguinho", com personagens e suas características.

As seções abaixo já incorporam as duas direções. Elas são preferências de produto; as restrições dos provedores continuam valendo e estão na seção E.

Respostas do Igor às perguntas da seção H (12/12/2026, 20h22), todas PREFERÊNCIAS registradas:

- **Movimento:** os personagens andam livremente pela sala. Controlar o personagem pode vir depois, mas não é o foco: a ideia é um "hub".
- **Testes:** ainda não há um grupo de testadores. Há contas de teste no YouTube, no Spotify e no SoundCloud.
- **Público:** o projeto é para qualquer pessoa, convidada pelo Igor ou chegando por um link compartilhado em qualquer lugar do mundo.

Consequências que essas respostas trazem (análise minha, nas seções D, F e G):

- **Plataforma pública muda o peso do Spotify.** O teto de 5 usuários do modo de desenvolvimento serve para testar, mas não para desconhecidos chegando por link. O YouTube embutido não pede conta de quem ouve, então vira o primeiro provedor oficial mais coerente.
- **Movimento livre muda o servidor.** Além do estado da música, a sala passa a distribuir posições em tempo real.
- **Plataforma pública antecipa a moderação.** Quem entra por link de qualquer lugar pode fazer spam ou assediar. Expulsar, silenciar e revogar o link entram no protótipo, não depois.
- **Testar sozinho muda a validação.** A parte técnica dá para testar com vários navegadores e clientes simulados. A parte social ("as pessoas voltam?") precisa de outras pessoas, então recrutar 3 a 5 testadores vira uma tarefa do plano.

### Direção de arte e mecânica (referências do Igor, 12/12/2026)

Igor mandou duas referências visuais. Elas servem como direção, não como algo a copiar: nenhuma arte, personagem ou marca de terceiros entra no projeto.

- **Referência 1, uma ilustração neon:** noite azul-marinho com neon verde e coral; a pista quadriculada fica dentro de uma moldura de TV; palco com DJ e telão; personagens fofos e variados (polvo, gato, caveira, cogumelo, corvo), todos com fones; "Tocando agora" com visualizador e contador de pessoas no topo; chat lateral com avatares e emojis; fila colaborativa embaixo.
- **Referência 2, uma sala do plug.dj (2012):** vídeo no centro do topo, painel com o DJ atual, tempo restante e aprovação do público, chat à direita, multidão na pista, cabine de DJ com votos ("woot" e "meh") e um botão para entrar na fila de DJs.

O que isso muda (análise minha):

- **O YouTube deixa de ser um problema de produto.** No modelo do plug.dj, o vídeo visível no telão é parte da experiência, o que casa com a exigência de player visível. FATO: o plug.dj usava YouTube e SoundCloud. HIPÓTESE: o mesmo modelo funciona hoje dentro dos termos atuais.
- **Mecânica nova a decidir (PENDÊNCIA):** "fila colaborativa", em que qualquer um adiciona faixas, ou "rodízio de DJs", em que cada pessoa entra na fila de DJs e toca uma faixa sua na vez dela. O PoC 3 usa a fila colaborativa, mostrando na cabine quem colocou a faixa atual. O rodízio muda o modelo de dados da fila.
- **Votos e reações entram no PoC 3.** São baratos e testam a sensação de plateia: quem vota "Curti!" dança. Pontos, fãs e rankings continuam fora, para não virar jogo (veja o risco 10).
- **A arte de verdade é trabalho de MVP.** O PoC usa personagens simples desenhados em código. A qualidade da referência 1 exige ilustração original, feita por uma pessoa artista ou por um processo de arte bem definido.

## A. Entendimento da visão

O produto é uma **sala de estar virtual com trilha sonora compartilhada**: um lugar persistente onde amigos ficam juntos, ouvem a mesma música no mesmo momento e conversam se quiserem. A música é o pretexto; a presença é o produto.

**Proposta central de valor (HIPÓTESE):** sentir que "estamos juntos agora" sem exigir esforço. Abrir um link, ver quem está ali, ouvir o mesmo que eles, e poder ficar em silêncio sem desaparecer.

**Diferencial a investigar (HIPÓTESE):** o Discord já resolve voz e chat, e o Spotify Jam já resolve fila compartilhada entre assinantes. Nenhum dos dois é feito para a **presença ambiente de baixa intensidade**: ficar horas numa sala, com avatar parado, percebendo que os outros também estão ali, e notando quando alguém coloca uma música. Se esse diferencial não se sustentar em teste com amigos reais, o produto vira "mais um player com chat".

Dois pontos que quero deixar explícitos desde já:

- **RESTRIÇÃO provável:** a parte "todos ouvem a mesma faixa comercial" depende de provedores que, pelo que verifiquei (seção E), limitam bastante esse uso. A identidade do produto precisa sobreviver a isso.
- **PROPOSTA:** tratar a sala, a presença e a fila como o núcleo, e o provedor de áudio como um plugin. Isso já está na sua visão; a pesquisa reforça que é necessário, não só elegante.

**A sala como um pequeno mundo (HIPÓTESE, a partir da direção do Igor):** a presença passiva fica muito mais visível quando cada pessoa é um personagem num cenário, e não um nome numa lista. Um personagem sentado no sofá com fones "diz" que alguém está ali ouvindo sem precisar de texto. Isso pode ser o diferencial mais forte contra Discord e Jam, que não têm espaço nem corpo. O cuidado é o produto continuar sendo sobre música e convívio, não sobre pontos, níveis ou tarefas.

## B. A melhor primeira noite

Cenário (PROPOSTA, para ser contestada): quinta-feira, 21h. Quatro amigos que não se veem há semanas.

1. **Criar a sala (Ana, 30 segundos).** Ana abre o site, digita um nome ("Quinta do Caos"), escolhe uma cor e um emoji como avatar. Não há cadastro: ela ganha uma identidade local que pode virar conta depois. A sala nasce com uma faixa já sugerida para não começar em silêncio.
2. **Convidar.** Ela copia o link e cola no grupo do WhatsApp. O link mostra uma prévia: nome da sala, quem está lá, o que está tocando.
3. **Primeira entrada (Bruno, no meio da faixa).** Bruno abre o link no celular. Antes de qualquer som, vê a sala: o avatar da Ana, a capa da música, uma barra de progresso andando. Um único botão grande, "Entrar e ouvir", resolve duas coisas: o navegador só libera áudio depois de um toque do usuário, e o Bruno decide quando quer ser visto. Ao tocar, o áudio começa **no ponto em que a sala está**, não do início. Os outros não percebem nada além de "Bruno chegou".
4. **Fila.** Carla entra e adiciona duas músicas. Elas aparecem com o avatar dela ao lado, então todos sabem de quem foi a escolha. Isso gera conversa ("Carla, que isso?").
5. **Presença discreta.** Diego entra, deixa o avatar parado e volta a trabalhar. A sala mostra "ouvindo" ao lado dele. Ninguém precisa falar para estar ali. Quando ele reage a uma música com um emoji, isso aparece por alguns segundos sobre o avatar.
6. **Queda e volta.** O Wi‑Fi do Bruno cai. O avatar dele fica esmaecido por alguns segundos em vez de sumir. Quando volta, o cliente pergunta ao servidor "qual o estado agora?" e retoma no ponto certo, sem reiniciar a faixa para os outros.
7. **Faixa que não toca.** Uma música não está disponível para a Carla. A sala não para: só ela vê "não disponível para você", continua vendo o que os outros ouvem, e volta a ouvir na próxima faixa.
8. **Fim.** À meia-noite a sala fica com um resumo leve: as músicas que tocaram e quem as colocou. Ninguém precisou "encerrar" nada; a sala continua existindo para a próxima quinta.

O teste dessa noite (HIPÓTESE): se no dia seguinte alguém do grupo abrir o link de novo sem ser chamado, a experiência funcionou.

## C. Primeiras hipóteses de produto

Todas as linhas abaixo são HIPÓTESES. A coluna "Por quê" diz o que a característica precisa provar.

| Característica | Classe | Por quê |
| --- | --- | --- |
| Entrar por link sem cadastro | Essencial | Fricção no convite mata a primeira noite. Conta pode vir depois. |
| Ver quem está na sala antes de entrar | Essencial | É o primeiro sinal de "tem gente aqui". |
| Entrar no ponto atual da faixa | Essencial | É a North Star literal. Sem isso, não é ouvir junto. |
| Presença passiva visível ("ouvindo", ausente, caiu) | Essencial | É o diferencial contra Discord e Jam. |
| Fila compartilhada com autoria | Essencial | Quem escolheu a música é o assunto da conversa. |
| Chat de texto simples | Essencial | Baixo custo, alto sinal. Voz fica fora. |
| Reconexão sem afetar os outros | Essencial | Sem isso, uma rede ruim derruba a sala. |
| Reações efêmeras sobre o avatar | Complementar | Interação de baixo esforço para quem não quer escrever. Barata de testar. |
| Sala persistente com histórico de faixas | Complementar | Motivo para voltar. Pode ser só a lista da última sessão. |
| Avatar customizável (cor + emoji) | Essencial (versão simples) | Com a direção de interface lúdica, o personagem vira o centro da presença. Ver "Personagens e cenário" abaixo. |
| Papéis (dono, DJ, ouvinte) e votação para pular | Complementar | Só importa quando o grupo crescer ou brigar. Começar com "todos controlam". |
| Compartilhar atividade fora da sala | Prematura | Exige perfis, privacidade e grafo social. |
| Sistema de amizades, feed, descoberta algorítmica | Prematura | Não ajuda a validar a sala. |
| Voz ou vídeo | Prematura | O Discord já faz bem; competir aqui dilui o diferencial. |
| Múltiplos provedores | Arquitetura agora; integrações em fases | Desejado pelo Igor. O núcleo nasce preparado para vários provedores; o protótipo liga um ou dois. |
| Apps nativos | Prematura | Navegador móvel cobre o protótipo. |

Uma discordância deliberada com a lista original (PROPOSTA): **começar sem papéis de anfitrião**. Na primeira noite entre amigos, todos podem pausar e pular. Se isso gerar briga nos testes, é a evidência para criar papéis. Começar com permissões é complexidade antes do problema.

### Personagens e cenário

A direção "quase um joguinho" abre um espectro. Cada degrau custa mais e entrega mais presença. Todos são PROPOSTAS.

| Nível | Como é | Custo estimado (HIPÓTESE) | Quando faz sentido |
| --- | --- | --- | --- |
| 1. Personagens em lugares fixos | Cenário 2D estático (uma sala, um sofá, uma vitrola). Cada pessoa ocupa um lugar. Estados animados: ouvindo, falando, ausente, caiu. Reações aparecem sobre a cabeça | Baixo a médio: sprites simples, sem física, só estado | Protótipo |
| 2. Personagens com características | Além do nível 1: escolher corpo, cor, acessório, instrumento favorito; o personagem "dança" conforme a música e reage a quem colocou a faixa | Médio: sistema de peças de avatar e arte original | MVP |
| 3. Movimento livre no espaço | Andar pela sala com teclado ou toque, chegar perto de alguém para conversar, cantos com clima diferente | Alto: posições em tempo real, colisão, acessibilidade mais difícil, mais tráfego de rede | Escolhido pelo Igor. Entra no protótipo numa versão simples: clicar ou usar o teclado para andar, sem física |

O que a interface lúdica deve evitar (PROPOSTA): pontos, rankings, missões e tudo que transforme a sala em obrigação. O teste é simples: ficar parado na sala deve continuar sendo uma forma completa de participar.

Requisitos que não somem por ser "jogo" (RESTRIÇÃO de qualidade): tudo que o cenário mostra precisa existir também em texto para leitor de tela (quem está, o que faz, o que toca), animações respeitam "reduzir movimento" e nada depende de mouse. A arte dos personagens precisa ser original ou com licença compatível com o projeto.

## D. Recorte do primeiro protótipo

**PROPOSTA:** um protótipo web, um servidor, um provedor local com faixas de licença aberta mais um provedor oficial de streaming, sem contas próprias. Duas pessoas em navegadores separados, de preferência em redes diferentes.

**O que ele precisa validar (hipóteses testáveis):**

1. Duas pessoas entram por link e se veem em menos de 10 segundos (meta inicial, HIPÓTESE).
2. Quem entra no meio da faixa ouve no mesmo ponto, com erro de sincronização percebido como "juntos". Meta inicial: diferença abaixo de 300 ms entre clientes em desktop, a ser refinada por teste. Esse número é um palpite, não um padrão.
3. Fila e pausa ficam consistentes quando as duas pessoas agem ao mesmo tempo.
4. Uma queda de rede de até 30 s volta ao estado certo sem afetar o outro.
5. Ficar parado na sala por 1 hora é agradável e não consome bateria ou CPU de forma notável.
6. As pessoas querem voltar (pergunta qualitativa depois da sessão).

**Dentro do escopo:** sala por link aberta a qualquer pessoa; cenário 2D em que os personagens andam livremente (clique ou teclado, sem física, só posição e destino); personagem com cor e uma ou duas características; estados ouvindo, ausente e caiu; fila com autoria; chat de texto; reconexão; moderação mínima (expulsar, silenciar, gerar um link novo); uma camada de provedores com dois adaptadores: o **provedor local** (faixas de licença aberta, sem credenciais) e o **YouTube** (player oficial visível). Um provedor por sala. O Spotify entra como terceiro adaptador para testar o modelo "cada um na própria conta", sabendo que fica limitado a 5 contas Premium.

**Fora, de propósito:** misturar provedores na mesma sala, Deezer (criação de apps suspensa), SoundCloud (registrar app exige Artist Pro; a PENDÊNCIA é saber se o Widget sozinho dispensa chave), controle fino do personagem e física, contas próprias, mobile nativo, recomendação, deploy público aberto.

**Por que YouTube antes do Spotify:** num produto aberto a qualquer pessoa, o primeiro provedor oficial precisa funcionar para quem chega sem conta e sem convite manual. O YouTube embutido atende isso; o Spotify, no modo de desenvolvimento, exige que cada usuário seja cadastrado e tenha Premium. O provedor local continua sendo a base: deixa qualquer contribuidor rodar o projeto sem chaves e mede a sincronização com controle total.

**Como testar sem um grupo de testadores (PROPOSTA):** a parte técnica com dois ou três perfis de navegador no seu computador, o celular na rede móvel e clientes simulados que entram, andam, colocam faixas e caem de propósito. A parte social com 3 a 5 pessoas recrutadas depois, em comunidades de música ou de open source, quando o protótipo estiver estável.

## E. Investigação preliminar de viabilidade

Resumo: **o modelo viável para várias plataformas é "cada pessoa toca no próprio player oficial, com a própria conta; a sala sincroniza só metadados e comandos".** Mesmo assim, cada provedor impõe um limite diferente: o Spotify aceita no máximo 5 usuários Premium por app sem aprovação, o YouTube exige o vídeo visível, o Deezer suspendeu a criação de apps novos e o SoundCloud proíbe apps de rádio. Fontes abertas em 12/12/2026; links na última seção. Não sou advogado: a leitura contratual abaixo é técnica, e qualquer uso público precisa de revisão jurídica (PENDÊNCIA).

### Spotify

| Ponto | O que a fonte diz | Classe |
| --- | --- | --- |
| Modo de desenvolvimento | Desde fev/2026 o dono do app precisa de Premium e cada app tem no máximo 5 usuários de teste. Alguns endpoints de metadados foram removidos ([TechCrunch](https://techcrunch.com/2026/02/06/spotify-changes-developer-mode-api-to-require-premium-accounts-limits-test-users/), imprensa, não fonte oficial) | FATO VERIFICADO (fonte secundária) |
| Acesso estendido | Desde 15/05/2025, reservado a apps "established, scalable, and impactful" que apoiem a estratégia da plataforma ([blog oficial](https://developer.spotify.com/blog/2025-04-15-updating-the-criteria-for-web-api-extended-access)). Os Termos falam em "business entity" ao pedir extensão | FATO VERIFICADO |
| Reprodução no navegador | O [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk) exige Premium e não pode ser usado comercialmente sem aprovação escrita | FATO VERIFICADO |
| Vários ouvintes de uma fonte | A [Developer Policy](https://developer.spotify.com/policy/) proíbe "non-interactive internet webcasting", com o exemplo: "an application which plays content from a single source to several simultaneous listeners" | FATO VERIFICADO |
| Replicar o Spotify | A mesma Policy lista como proibidos produtos que "mimic or replace core Spotify experiences". O Spotify tem um recurso próprio de escuta em grupo (Jam), o que torna nosso caso sensível | FATO VERIFICADO (cláusula); HIPÓTESE (aplicação ao nosso caso) |
| Uso comercial | A Policy só permite usos comerciais limitados para apps que não fazem streaming | FATO VERIFICADO |
| Armazenamento | Os [Developer Terms](https://developer.spotify.com/terms) (atualizados em 08/12/2026) proíbem bancos ou compilações de conteúdo do Spotify; só metadados e capas podem ser cacheados. Dados de quem desconecta devem ser apagados em até 5 dias (Policy) | FATO VERIFICADO |
| Mudança unilateral | Os Termos permitem ao Spotify limitar acesso "without notice" e encerrar os termos por aviso. A Policy publicada já mostra vigência a partir de 07/01/2027, ou seja, há uma revisão em curso | FATO VERIFICADO |

**Leitura (HIPÓTESE):** no modelo em que cada pessoa usa a *própria* conta Premium e nós só enviamos "toque a faixa X na posição Y", não há "uma fonte para vários ouvintes". Isso torna o Spotify **utilizável para o protótipo**: até 5 amigos com Premium, cadastrados manualmente no painel do app. O limite que continua valendo é o de crescimento: passar de 5 usuários exige acesso estendido, que hoje mira empresas com uso "estabelecido e escalável". Para um projeto open source sem empresa, isso é improvável no curto prazo. Há ainda dois pontos sensíveis: o recurso parece com o Jam do próprio Spotify, e a Policy proíbe apps que são "games", o que pede cuidado com a interface lúdica (seção G). Classifico o Spotify como **RESTRIÇÃO de escala**, não de viabilidade técnica.

### YouTube

| Ponto | O que a fonte diz | Classe |
| --- | --- | --- |
| Controle do player | A [IFrame Player API](https://developers.google.com/youtube/js_api_reference) oferece `seekTo`, `getCurrentTime`, eventos de estado e `onAutoplayBlocked`. `setPlaybackRate` não garante a mudança | FATO VERIFICADO |
| Vídeos bloqueados | Erros 101 e 150: o dono do vídeo não permite embed. Muitos clipes oficiais podem cair aqui | FATO VERIFICADO (erro); HIPÓTESE (frequência) |
| Player visível | [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality): viewport mínimo de 200×200 px, nada sobreposto ao player, autoplay só com o player visível, no máximo um player em autoplay por tela | FATO VERIFICADO |
| Áudio separado e segundo plano | [Developer Policies](https://developers.google.com/youtube/terms/developer-policies) (atualizadas em 06/11/2026) proíbem separar áudio do vídeo e tocar a partir de um player em segundo plano | FATO VERIFICADO |
| Sincronizar a posição entre clientes | As Policies não tratam disso. Cada pessoa usa o player oficial no próprio navegador | FATO VERIFICADO (ausência); HIPÓTESE (permitido) |
| Monetização e dados | Proibido cobrar para assistir no player embutido ou vender anúncio sobre o conteúdo; dados da API só podem ser guardados por até 30 dias | FATO VERIFICADO |

**Leitura (HIPÓTESE):** o YouTube é o provedor comercial mais viável para uma fase 2, *se* aceitarmos que a sala mostra o vídeo (não é um "rádio"), que a aba precisa estar visível e que algumas faixas não tocarão. Isso conflita com o cenário "Diego trabalhando com a sala em segundo plano". É uma tensão de produto, não só técnica.

### Deezer

| Ponto | O que a fonte diz | Classe |
| --- | --- | --- |
| Criar app novo | Na comunidade oficial do Deezer, em 09/06/2026, um usuário marcado como "Superuser" escreveu que o Deezer "has suspended new application creation indefinitely" por violações de termos e abusos de segurança ([thread](https://en.deezercommunity.com/other-devices-49/impossible-de-creer-une-app-migration-spotify-vers-deezer-pour-un-projet-de-decouvert-et-jeux-musicaux-82752)). O [portal de desenvolvedores](https://developers.deezer.com/) não mostra esse aviso | HIPÓTESE forte (fonte não é funcionário confirmado) |
| Termos de reprodução | Não verifiquei, porque sem app novo a questão é secundária agora | PENDÊNCIA |

**Leitura:** até a criação de apps reabrir, o Deezer só entra como link para o próprio Deezer. Um teste de 5 minutos tentando criar um app confirma ou derruba isso (PENDÊNCIA, precisa da sua conta).

### SoundCloud

| Ponto | O que a fonte diz | Classe |
| --- | --- | --- |
| Credenciais | Registrar app exige assinatura **Artist Pro** ([Get an API key](https://developers.soundcloud.com/docs/api/register-app)) | FATO VERIFICADO |
| Player embutido | O [Widget API](https://developers.soundcloud.com/docs/api/html5-widget) tem `play`, `pause`, `seekTo`, `getPosition` (assíncrono) e eventos. A página não diz se exige chave | FATO VERIFICADO |
| Atribuição | Ao exibir ou tocar conteúdo, creditar o SoundCloud e incluir links visíveis de volta ([API Terms](https://developers.soundcloud.com/docs/api/terms-of-use), vigência 30/03/2024) | FATO VERIFICADO |
| Proibições relevantes | Proibido criar "webcasting radio app" e serviço que agregue e transmita conteúdo de vários usuários como serviço sob demanda, salvo licença. Sem modo offline nem download | FATO VERIFICADO |
| Uso comercial | "Permitted for some commercial purposes", com lista de usos aceitáveis | FATO VERIFICADO |

**Leitura (HIPÓTESE):** o SoundCloud é o provedor mais aberto para tocar sem conta do ouvinte, via widget. O risco é nossa sala ser vista como "rádio" se um anfitrião dita a sequência para todos. A sala com fila colaborativa é mais interativa que uma rádio, mas essa é uma interpretação nossa.

### Apple Music (verificação parcial)

Existe o MusicKit JS para tocar no navegador com assinatura Apple Music. Encontrei um desenvolvedor perguntando, em julho de 2026 no [fórum oficial da Apple](https://developer.apple.com/forums/thread/838157), exatamente sobre o nosso caso: cada ouvinte toca a mesma faixa na própria assinatura e o servidor só envia o id e a posição. Ele cita uma cláusula, "MusicKit Content cannot be synchronized with any other content", e a dúvida segue **sem resposta da Apple**. Não li o contrato original. PENDÊNCIA.

### As sete abordagens, separadas

| Abordagem | Spotify | YouTube | Fonte própria licenciada |
| --- | --- | --- | --- |
| 1. Sincronizar metadados | Possível, com link de volta obrigatório | Possível, cache até 30 dias | Livre |
| 2. Sincronizar comandos | Cada usuário Premium, limite de 5 sem aprovação | Sem proibição encontrada | Livre |
| 3. Sincronizar posição | Idem 2 | Via `seekTo`; precisão não medida | Livre, controle total |
| 4. Controlar players individuais | Web Playback SDK, Premium | IFrame API, player visível | Elemento `<audio>` ou Web Audio |
| 5. Embutir player oficial | Sim | Sim, com regras de tamanho | Não se aplica |
| 6. Retransmitir áudio | Proibido | Proibido | Permitido se a licença permitir |
| 7. Hospedar arquivos | Proibido | Proibido | Permitido se a licença permitir |

As linhas 6 e 7 são justamente o que não devemos fazer com provedores comerciais. Nenhuma proposta deste documento tenta contornar essas regras.

### Alternativa independente

**PROPOSTA:** um provedor "local" com 20 a 50 faixas em domínio público ou CC0/CC BY, servidas pelo nosso próprio servidor como arquivos estáticos. Isso permite testar sincronização com precisão total e roda sem credenciais, o que também resolve o "contribuidor externo executa o projeto sem nossas chaves". **PENDÊNCIA:** ainda não verifiquei catálogos específicos. Cada faixa precisa de licença registrada por arquivo, e CC BY exige atribuição visível. Gravações de obras em domínio público podem ter direitos próprios sobre a gravação: não basta a composição ser antiga.

### Modelo multi-provedor: cada um no seu player

**PROPOSTA:** a sala guarda uma faixa abstrata (título, artista, duração, ISRC quando houver) e o estado de reprodução. Cada participante escolhe com qual provedor ouve. O cliente dele traduz a faixa abstrata para o item daquele provedor e toca no player oficial, com a própria conta.

O que isso resolve e o que não resolve:

- **Resolve:** nenhum áudio passa pelo nosso servidor (abordagens 6 e 7 ficam fora); cada provedor vira um adaptador isolado; a sala funciona mesmo que um provedor saia do ar ou mude os termos.
- **Não resolve:** cada pessoa ainda precisa de conta no provedor que escolheu (Premium no Spotify, assinatura no Apple Music). O limite de 5 usuários do Spotify continua. O YouTube continua exigindo o vídeo na tela.
- **Problema novo, o maior deles (RISCO):** achar a "mesma" música em catálogos diferentes. Versões ao vivo, remasters e faixas que só existem num provedor vão divergir. O ISRC ajuda, mas não verifiquei hoje quais APIs ainda expõem esse campo. PENDÊNCIA.
- **Problema novo (RISCO):** a duração pode diferir alguns segundos entre provedores, então "posição 1:32" não é exatamente o mesmo momento musical para todos. Isso afeta a meta de sincronização.
- **Comportamento proposto quando não há correspondência:** a pessoa vê "esta faixa não existe no seu provedor", continua vendo o que os outros ouvem e volta na próxima. É o mesmo caso da Carla na seção B.

Uma variante mais simples para começar (PROPOSTA): **um provedor por sala**. A sala é "sala Spotify" ou "sala YouTube", e todos usam o mesmo. Isso elimina o problema de correspondência no protótipo e mantém o núcleo pronto para misturar depois.

## F. Hipótese arquitetural inicial

**Recomendação preliminar (PROPOSTA):** um monólito modular em **TypeScript nos dois lados**, com WebSocket, servidor autoritativo sobre o estado da sala e o protocolo descrito num esquema explícito, para que o servidor possa ser reescrito em outra linguagem sem mudar os clientes. Não é decisão; os critérios de reconsideração estão no fim.

### O modelo de sincronização que qualquer stack precisa implementar

Isso pesa mais que a linguagem (PROPOSTA):

- **Autoridade:** o servidor guarda o estado da sala: faixa atual, instante de início no relógio do servidor, pausado ou não, e um número de versão que cresce a cada mudança.
- **Relógio:** cada cliente estima a diferença entre seu relógio e o do servidor trocando alguns pings (o mesmo princípio do NTP) e recalcula de tempos em tempos.
- **Posição:** o cliente calcula "onde a faixa deveria estar agora" a partir do estado e da diferença de relógio, e corrige o player local. Pequenos desvios se corrigem com ajuste de velocidade; grandes, com salto. No YouTube o ajuste de velocidade não é garantido (seção E).
- **Comandos:** cada comando carrega a versão que o cliente viu. O servidor rejeita comandos baseados em versão antiga, o que resolve "comando velho sobrescreve estado novo". Cada comando tem um id para ignorar duplicados.
- **Reconexão:** o cliente que volta pede o estado completo, não tenta reaplicar o que perdeu.
- **Falha individual vs. global:** "não consigo tocar" é um estado do participante, nunca um comando para a sala.

### Três stacks realistas

| Critério | TypeScript (Node) nos dois lados | Go no servidor + TS no cliente | Elixir/Phoenix + TS no cliente |
| --- | --- | --- | --- |
| Tempo real | WebSocket via biblioteca madura; tudo manual | WebSocket via biblioteca; goroutines facilitam uma sala por processo | Channels e Presence já vêm no framework |
| Presença | Implementar | Implementar | Pronta (Phoenix Presence) |
| Tipos compartilhados cliente/servidor | Sim, mesmo código | Não; gerar a partir de esquema | Não; gerar a partir de esquema |
| Base de contribuidores | Maior (HIPÓTESE) | Grande | Menor (HIPÓTESE) |
| Custo para rodar localmente | Baixo | Muito baixo, binário único | Médio, runtime da BEAM |
| Escala futura | Precisa de pub/sub externo para vários servidores | Idem | Distribuição nativa entre nós |
| Risco principal | Erros de concorrência sutis e um único event loop | Mais código para o mesmo resultado | Curva de aprendizado e menos contribuidores |

**Por que TypeScript primeiro:** o cliente será TypeScript de qualquer jeito, e o maior risco do protótipo é o protocolo de sincronização, que fica mais fácil de iterar com tipos compartilhados. A escala de um protótipo de amigos não exige desempenho especial (HIPÓTESE, sem benchmark).

**Por que não os outros agora:** Phoenix é o melhor encaixe técnico para presença e salas, e seria minha segunda opção; perde por exigir uma linguagem que talvez nenhum de nós domine. Go é ótimo para operar, mas duplica o modelo de dados. Rust não entra: o problema não é desempenho bruto, e o custo de contribuição é alto.

**Reversibilidade:** alta para o servidor, se o protocolo for um contrato versionado; baixa para o modelo de sincronização, que deve ser bem testado antes de crescer.

**Critério de reconsideração:** se você tiver familiaridade forte com Elixir ou Go, ou se os testes mostrarem que o event loop do Node introduz atraso mensurável na sincronização.

### O cenário com personagens no cliente

Três formas de desenhar a sala no navegador (PROPOSTA):

| Opção | Bom para | Custo |
| --- | --- | --- |
| HTML/CSS + SVG | Níveis 1 e 2; acessibilidade quase de graça, porque cada personagem é um elemento com texto | Poucas dezenas de personagens animados é o teto confortável (HIPÓTESE) |
| Canvas 2D com biblioteca de renderização | Nível 3, muitas animações, efeitos | Acessibilidade precisa de uma camada paralela em HTML |
| Motor de jogo web completo | Movimento, física, mapas | Pesado para o que validamos agora; puxa o produto para "jogo" |

**Recomendação preliminar, revista para movimento livre:** HTML/CSS + SVG ainda dá conta de uma sala com poucas dezenas de personagens andando, porque cada personagem é só um elemento que desliza até um destino, e mantém a acessibilidade simples. Canvas passa a ser a opção provável no MVP, se as salas ficarem grandes ou o cenário ficar rico. Um PoC pequeno com 30 personagens simulados andando ao mesmo tempo responde isso com dado, não com opinião.

**O que o movimento livre muda no servidor (PROPOSTA):** o cliente envia só o destino ("quero ir para x,y"), não cada passo. O servidor valida e repassa; os outros clientes animam o caminho. Isso mantém o tráfego baixo e separa dois tipos de estado: posição, que pode perder uma atualização sem problema, e música e fila, que não podem.

## G. Principais riscos

Ordenados pelo que precisa ser investigado antes de implementar.

| # | RISCO | Impacto | Como investigar antes de codar |
| --- | --- | --- | --- |
| 1 | Sem música comercial, os amigos não se importam com a sala | Invalida a proposta de valor | Teste de 1 noite com faixas abertas e pergunta direta; e conversar com 5 grupos sobre o que ouvem juntos hoje |
| 2 | Spotify nunca aprovar acesso além de 5 usuários | Produto fica restrito a grupos pequenos com Spotify | Já verificado: alto. Usar no protótipo, mas nunca como único provedor |
| 3 | YouTube exigir vídeo visível e aba em primeiro plano | Quebra o uso "ouvindo enquanto trabalho" | PoC curto: dois navegadores com player embutido, medir desvio e testar comportamento com a aba em segundo plano dentro das regras |
| 4 | Sincronização pior que o perceptível em celular ou rede ruim | "Juntos" vira "quase juntos" | PoC de sincronização com provedor local e latência artificial, medindo erro por cliente |
| 5 | Autoplay bloqueado e iOS exigindo toque | Entrada com fricção | Desenhar o botão "Entrar e ouvir" desde o início |
| 6 | O diferencial "presença passiva" não ser percebido | Produto vira Discord pior | Observar sessões longas no protótipo |
| 7 | Licenças das faixas abertas mal verificadas | Problema legal num projeto público | Registro de licença por arquivo antes de qualquer repositório público |
| 8 | Mudança unilateral de termos dos provedores | Integração quebra sem aviso | Provedores como plugins isolados; o núcleo funciona sem nenhum |

Os riscos 1 e 4 podem ser investigados com um custo bem baixo e decidem quase todo o resto.

Riscos trazidos pelas direções de 12/12:

| # | RISCO | Impacto | Como investigar antes de codar |
| --- | --- | --- | --- |
| 9 | Correspondência de faixas entre catálogos falhar com frequência | Salas mistas viram frustração | Amostra manual de 50 faixas que o grupo ouve, buscando em cada provedor |
| 10 | Interface lúdica ser lida como "game" pela Policy do Spotify, que proíbe apps desse tipo | Perda do acesso ao Spotify | Manter o cenário sem mecânicas de jogo (pontos, metas, vitória); revisão jurídica antes de publicar |
| 11 | O cenário com personagens custar mais que a sincronização e atrasar o teste principal | Validamos a arte antes da experiência | Protótipo no nível 1; arte simples e substituível |
| 12 | Acessibilidade sacrificada pelo visual | Exclui pessoas e contradiz os princípios do projeto | Estado da sala sempre disponível também em texto, desde o primeiro dia |

Riscos de uma plataforma pública, a partir das respostas do Igor:

| # | RISCO | Impacto | Como investigar antes de codar |
| --- | --- | --- | --- |
| 13 | Spam e assédio em salas abertas por link | Afasta pessoas e gera responsabilidade legal | Modelagem de ameaças curta; moderação mínima no protótipo |
| 14 | Validar a parte social sem testadores | Construímos algo tecnicamente bom que ninguém quer | Recrutar 3 a 5 testadores antes do fim do protótipo |
| 15 | Custos e LGPD com usuários de qualquer país | Obrigações legais e conta de servidor | Coletar o mínimo (sem contas, sem e-mail) no protótipo; pesquisar em Technical Research |

## H. Perguntas estratégicas

As três perguntas desta rodada foram respondidas pelo Igor em 12/12/2026 (ver "Direções do Igor" no topo). As pendências que continuam abertas, sem urgência:

- Linguagem de servidor que você prefere revisar e manter (seção F).
- Se a sua conta Spotify é Premium, requisito para criar o app no modo de desenvolvimento.
- Licença do software: com plataforma pública e auto-hospedagem possível, a AGPLv3 ganha peso. Fica para Technical Research.

**Transição de modo (PROPOSTA):** considero o Discovery suficiente para passar a **Technical Research**, com três PoCs pequenos e descartáveis, fora de qualquer repositório definitivo: (1) sincronização com provedor local sob latência artificial; (2) dois players do YouTube sincronizados, medindo o desvio; (3) 30 personagens simulados andando numa sala. Junto vem a pesquisa de licença, LGPD e catálogos de música aberta. Nada disso começa sem sua autorização.

## Fontes

Todas abertas em 12/12/2026.

- [Spotify Developer Terms](https://developer.spotify.com/terms), última atualização 08/12/2026
- [Spotify Developer Policy](https://developer.spotify.com/policy/), vigência indicada a partir de 07/01/2027
- [Spotify Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk)
- [Spotify: Updating the Criteria for Web API Extended Access](https://developer.spotify.com/blog/2025-04-15-updating-the-criteria-for-web-api-extended-access), 15/04/2025
- [Spotify: Quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes) (a página hoje só descreve cotas e limites de requisição, sem números publicados)
- [TechCrunch: Spotify changes developer mode API](https://techcrunch.com/2026/02/06/spotify-changes-developer-mode-api-to-require-premium-accounts-limits-test-users/), 06/02/2026 (fonte secundária; confirmar no painel de desenvolvedor)
- [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies), atualizadas 06/11/2026
- [YouTube Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality), atualizada 03/12/2026
- [YouTube IFrame Player API Reference](https://developers.google.com/youtube/js_api_reference), atualizada 03/12/2026

Não verificado ainda: os YouTube API Services Terms of Service em si, catálogos de música com licença aberta, e licenças de software (fica para Technical Research).

Adicionadas em 12/12/2026, depois das direções do Igor:

- [Deezer Community: "Impossible de créer une app"](https://en.deezercommunity.com/other-devices-49/impossible-de-creer-une-app-migration-spotify-vers-deezer-pour-un-projet-de-decouvert-et-jeux-musicaux-82752), resposta de 09/06/2026
- [Deezer for Developers](https://developers.deezer.com/)
- [SoundCloud API Terms of Use](https://developers.soundcloud.com/docs/api/terms-of-use), vigência 30/03/2024
- [SoundCloud: Get an API key](https://developers.soundcloud.com/docs/api/register-app)
- [SoundCloud Widget API](https://developers.soundcloud.com/docs/api/html5-widget)
- [Apple Developer Forums: MusicKit JS e escuta compartilhada](https://developer.apple.com/forums/thread/838157), julho de 2026, sem resposta oficial
