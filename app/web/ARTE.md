# Arte da sala

| Arquivo | O que é | Origem | Licença |
| --- | --- | --- | --- |
| `public/art/pista-neon.webp` | Fundo da sala: pista quadriculada, palco com a mesa do DJ, telão, caixas de som e camarotes. | Gerada pelo Igor no Nano Banana 3 (Google), a partir de um prompt escrito pelo Claude no projeto; enviada em 16/12/2026 (original 2720×1530 PNG), reduzida para 1920×1080 WebP. | PENDÊNCIA: o Igor ainda não confirmou os termos de uso da ferramenta para esse uso. Não é coberta pela AGPL do código. |

`web/scene-art.ts` posiciona a imagem pelas medidas da arte (cópia de referência com 2000 px de largura).
Ao trocar a imagem por outra com outra composição, ajuste ali a escala, a posição do tampo da mesa e o
recorte da frente da mesa, e em `shared/space.ts` a linha `FLOOR_TOP` onde a pista livre começa.
