// Texto do balão de fala que aparece sobre o personagem quando a pessoa escreve no chat.
import { Pix, PX } from "./pixel.ts";

const BUBBLE_CHARS = 26;
const BUBBLE_LINES = 3;

/** Quebra o texto em até 3 linhas curtas; o resto vira "…" (o chat tem o texto inteiro). */
export function wrapBubble(text: string, perLine = BUBBLE_CHARS, maxLines = BUBBLE_LINES): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (let w of words) {
    while ([...w].length > perLine) {
      // Palavra gigante (link, "kkkkkkkk"): corta no meio.
      if (cur) lines.push(cur), (cur = "");
      lines.push([...w].slice(0, perLine).join(""));
      w = [...w].slice(perLine).join("");
    }
    const next = cur ? `${cur} ${w}` : w;
    if ([...next].length > perLine) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const out = lines.slice(0, maxLines);
  const last = [...out[maxLines - 1]!];
  out[maxLines - 1] = (last.length >= perLine ? last.slice(0, perLine - 1).join("") : last.join("")).trimEnd() + "…";
  return out;
}

/** Contorno do balão em pixel art (ADR 0023): cantos em degrau e ponta em escada apontando para a cabeça. */
export interface BubbleArt {
  /** Corpo do balão, que pode ser deslocado para não sair da cena. */
  box: SVGGElement;
  /** Ponta, que fica sempre sobre a cabeça. */
  tail: SVGGElement;
  /** Tamanho do corpo, em unidades da cena (já arredondado para pixels inteiros). */
  width: number;
  height: number;
}

export function bubbleArt(width: number, height: number, lift: number, me: boolean): BubbleArt {
  const fill = me ? "#fff6d8" : "#fbf8ff";
  const wp = Math.ceil(width / PX / 2) * 2;
  const hp = Math.ceil(height / PX);
  const bottom = -Math.round(lift / PX);
  const x0 = -wp / 2;
  const y0 = bottom - hp;
  const body = new Pix().rect(x0, y0, wp, hp, fill);
  for (const [x, y] of [[x0, y0], [x0 + wp - 1, y0], [x0, bottom - 1], [x0 + wp - 1, bottom - 1]] as const) body.fill.delete(`${x},${y}`);
  // Sombra de 1 pixel embaixo, como nos sprites.
  body.rect(x0 + 1, bottom + 1, wp - 1, 1, "rgba(5,3,20,.35)", true);
  const tail = new Pix().rect(-2, bottom, 4, 1, fill).rect(-1, bottom + 1, 2, 1, fill);
  // Abre a borda do balão onde a ponta encosta (detalhe: não ganha contorno por cima).
  tail.rect(-2, bottom - 1, 4, 1, fill, true);
  const NS = "http://www.w3.org/2000/svg";
  const box = document.createElementNS(NS, "g") as SVGGElement;
  const tailG = document.createElementNS(NS, "g") as SVGGElement;
  body.render(box, "speech-px");
  tail.render(tailG, "speech-px");
  return { box, tail: tailG, width: wp * PX, height: hp * PX };
}
