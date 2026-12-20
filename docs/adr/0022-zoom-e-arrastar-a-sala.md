# ADR 0022: Zoom e arrastar a sala no celular

- Status: PROPOSTA (pedido do Igor de 2026-12-20, item 5 da lista de estética nova; vira DECISÃO APROVADA
  com o merge)
- Data: 2026-12-20

## Contexto

No celular a sala inteira cabia numa faixa estreita: os bichos ficavam minúsculos e, em pé, os botões de
voto e reação em três fileiras espremiam a cena até quase sumir.

## Decisão

- **Câmera só no viewBox do SVG** (`web/camera.ts`): zoom de 1x a 3x e arrastar. Tudo na cena acompanha
  (bichos, móveis, balões). O telão continua fora do SVG, fixo e sempre visível, como pedem as regras dos
  players.
- **Gestos:** pinça com dois dedos e roda do mouse dão zoom em volta do ponto tocado; com zoom, um dedo
  arrasta a sala. Um arrasto (mais de 8 px) ou pinça não vira clique: não anda nem abre perfil.
  Sem zoom, o dedo continua rolando a página (`touch-action: pan-y`).
- **Botões** +, − e "ver a sala toda" no canto da cena; teclas `+`, `-` e `0` com a cena focada.
- **Seguir você:** com zoom, se o seu bicho sai do miolo da vista, a câmera vai atrás devagar; depois de
  um gesto, ela espera 4 s antes de voltar a seguir.
- **Celular em pé (até 560 px):** a sala começa em 1,7x, ganha altura (a página rola até o chat) e os
  botões de voto, reação e gesto viram uma faixa só que rola de lado.

## Riscos

- A faixa de botões rola de lado: quem não perceber pode não achar "Pular". Ela começa no "Meh" e o resto
  aparece ao arrastar.
- Sem dependência nova; não muda o servidor.
