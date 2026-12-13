// Texto do balão de fala que aparece sobre o personagem quando a pessoa escreve no chat.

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
