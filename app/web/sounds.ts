// Sons curtinhos da sala (ADR 0023): um "plim" quando alguém entra e um "pop" quando alguém curte.
// Sintetizados na hora com a Web Audio API, sem arquivo de áudio (nada a licenciar) e bem baixinhos.
// A pessoa liga e desliga no botão 🔔 da sala; a escolha fica guardada neste navegador.

const KEY = "vhub.efeitos";
/** Volume máximo dos efeitos: bem abaixo da música. */
const GAIN = 0.07;
/** Muitas curtidas juntas tocam um pop só. */
const MIN_GAP_MS = 120;

let ctx: AudioContext | null = null;
let last = 0;

export function soundsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundsOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* modo privado: vale só nesta aba */
  }
}

/** Uma nota curta: frequência inicial e final (Hz), início e duração (s) depois de agora. */
interface Note {
  from: number;
  to: number;
  at: number;
  dur: number;
  type?: OscillatorType;
}

function play(notes: Note[]): void {
  if (!soundsOn()) return;
  const now = performance.now();
  if (now - last < MIN_GAP_MS) return;
  last = now;
  try {
    ctx ??= new AudioContext();
    // O navegador só deixa tocar depois de um toque ou clique da pessoa; sem isso, fica em silêncio.
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = n.type ?? "square";
      osc.frequency.setValueAtTime(n.from, t0 + n.at);
      osc.frequency.exponentialRampToValueAtTime(n.to, t0 + n.at + n.dur);
      g.gain.setValueAtTime(0.0001, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(GAIN, t0 + n.at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0 + n.at);
      osc.stop(t0 + n.at + n.dur + 0.02);
    }
  } catch {
    /* sem Web Audio: segue sem som */
  }
}

/** Alguém (ou você) entrou na sala: duas notas subindo, estilo videogame. */
export function playJoin(): void {
  play([
    { from: 660, to: 660, at: 0, dur: 0.08 },
    { from: 990, to: 990, at: 0.08, dur: 0.12 },
  ]);
}

/** Alguém curtiu a faixa: um pop rápido que sobe. */
export function playWoot(): void {
  play([{ from: 420, to: 1250, at: 0, dur: 0.09, type: "triangle" }]);
}
