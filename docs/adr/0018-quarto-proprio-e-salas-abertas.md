# ADR 0018: Quarto próprio e lista de salas abertas

- Status: PROPOSTA (o Igor pediu em 2026-12-20 "quarto próprio: cada pessoa tem uma sala que ela decora e
  onde ela toca as músicas dela, com uma lista de salas abertas para visitar"; vira DECISÃO APROVADA com o merge)
- Data: 2026-12-20
- Decorar com móveis depende do ADR 0016 (sala isométrica e móveis) e entra num PR seguinte.

## Decisão

- **Quarto** = uma sala de música que pertence a um perfil salvo (ADR 0011). Botão **Meu quarto** na
  página inicial chama `POST /api/home` com id e segredo do perfil. A tabela `homes` (mesmo SQLite)
  guarda id da sala, código, chave de dono, nome e se está na lista. Quando a sala some (vazia por
  10 min, ADR 0014), o próximo "Meu quarto" remonta o quarto com o **mesmo id, link e chave**; assim os
  móveis guardados com o id da sala (ADR 0016) voltam junto.
- Um quarto por perfil. Abrir o quarto **não exige a chave de anfitrião**: é o que dá sentido a cada
  pessoa ter o seu. `VHUB_QUARTOS=off` desliga (aí só cria sala quem tem a chave). PENDÊNCIA: o Igor
  escolhe entre isso e exigir a chave também para quartos.
- **Lista de salas abertas:** o dono de qualquer sala dá um nome (até 40 caracteres) e marca "Mostrar na
  lista" (ação `set-listing`). `GET /api/rooms/open` lista essas salas (até 100, as mais cheias primeiro)
  com nome, bicho do dono, pessoas e o que toca. A página inicial mostra a lista e atualiza a cada 10 s.
  Quem vê a lista entra **sem convite**: o código vai junto. Para fechar de novo, o dono desmarca e, se
  quiser, troca o código.
- O nome aparece no topo da sala; tudo como texto, nunca HTML.

## Riscos

- Perfis são grátis: quem criar muitos perfis abre muitos quartos, até o teto de 500 salas
  (`MAX_ROOMS`). Aceito enquanto o servidor é o PC do Igor; `VHUB_QUARTOS=off` resolve na hora.
- Sala listada é pública para quem tem o endereço do servidor. Por isso nenhuma sala entra na lista
  sem o dono marcar.
