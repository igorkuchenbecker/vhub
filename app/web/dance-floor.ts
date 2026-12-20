// Pista que reage à música (ADR 0024). O vhub não ouve o áudio (o som vem dos players oficiais, que não
// deixam ler as batidas), então o "ritmo" é um compasso fixo de BEAT_MS, com a mesma fase para todo mundo
// (contada do início da faixa no relógio do servidor). O que muda a pista é a sala: quanto mais gente
// curte a faixa, mais anéis de ladrilhos acendem e mais rápido piscam; cada "Curti!" solta uma onda de luz
// a partir de quem curtiu e faz as caixas de som piscarem.
import type { Playback } from "../shared/protocol.ts";

/** Um compasso de 120 batidas por minuto. */
export const BEAT_MS = 500;
/** Até que distância (em ladrilhos) a onda de um "Curti!" chega, e quanto ela demora por ladrilho. */
export const RIPPLE_RADIUS = 6;
export const RIPPLE_STEP_MS = 70;
const FLASH_MS = 1200;

/**
 * Energia da pista, de 0 a 3. 0: nada tocando. 1: tocando, ninguém curtiu (só a pista do meio).
 * 2: alguém curtiu. 3: metade ou mais de quem está ouvindo curtiu (a sala inteira acende).
 * Quem toca não conta como ouvinte (não vota na própria faixa).
 */
export function energyLevel(playing: boolean, woots: number, listeners: number): 0 | 1 | 2 | 3 {
  if (!playing) return 0;
  if (woots <= 0) return 1;
  const others = Math.max(1, listeners - 1);
  return woots / others >= 0.5 ? 3 : 2;
}

/**
 * Atraso (negativo, em ms) que põe a animação de todo mundo na mesma batida: quanto já andou do
 * compasso atual desde que a faixa começou, no relógio do servidor.
 */
export function beatDelay(playback: Pick<Playback, "startedAt"> | undefined, serverNow: number): number {
  if (!playback) return 0;
  const into = (((serverNow - playback.startedAt) % (BEAT_MS * 2)) + BEAT_MS * 2) % (BEAT_MS * 2);
  return -Math.round(into);
}

/** Distância em ladrilhos (em 8 direções, como se anda na sala) usada pela onda de luz. */
export function rippleDistance(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export interface DanceFloor {
  /** Chame quando muda a faixa, a pausa, os votos ou quem está na sala. */
  update(playback: Playback | undefined, playing: boolean, woots: number, listeners: number, serverNow: number): void;
  /** Alguém curtiu: onda de luz a partir do ladrilho (x, y) e flash nas caixas de som. */
  woot(x: number, y: number): void;
}

export function mountDanceFloor(svg: SVGSVGElement, reducedMotion: boolean): DanceFloor {
  let lastStart: number | undefined;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  const tiles = (): SVGPolygonElement[] => Array.from(svg.querySelectorAll<SVGPolygonElement>("#dance-lights .dance-tile"));
  return {
    update(playback, playing, woots, listeners, serverNow) {
      const level = energyLevel(playing, woots, listeners);
      svg.dataset.energy = String(level);
      // A fase só muda quando troca a faixa (ou ao entrar); recalcular a cada voto daria um tranco.
      if (playback?.startedAt !== lastStart) {
        lastStart = playback?.startedAt;
        svg.style.setProperty("--beat-delay", `${beatDelay(playback, serverNow)}ms`);
      }
    },
    woot(x, y) {
      clearTimeout(flashTimer);
      svg.classList.add("woot-flash");
      flashTimer = setTimeout(() => svg.classList.remove("woot-flash"), FLASH_MS);
      if (reducedMotion) return;
      for (const t of tiles()) {
        const d = rippleDistance(Number(t.dataset.x), Number(t.dataset.y), x, y);
        if (d > RIPPLE_RADIUS) continue;
        t.animate(
          [{ opacity: 0.95, fill: "#ffffff" }, { opacity: 0.7, offset: 0.35 }, { opacity: 0 }],
          { duration: 650, delay: d * RIPPLE_STEP_MS, easing: "steps(4, end)", composite: "replace" },
        );
      }
    },
  };
}
