// Gera as faixas de teste do catálogo local. São criadas pelo próprio vhub, então não há
// questão de licença. Ficam em public/audio/ e não vão para o git.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 16_000;
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "web", "public", "audio");

function wav(samples: Float32Array): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** Um bipe de 30 ms por segundo; a cada 10 s, um bipe mais agudo. Bom para medir de ouvido. */
function clickTrack(seconds: number): Float32Array {
  const s = new Float32Array(seconds * RATE);
  for (let sec = 0; sec < seconds; sec++) {
    const f = sec % 10 === 0 ? 1500 : 1000;
    const start = sec * RATE;
    for (let i = 0; i < 0.03 * RATE; i++) {
      const env = 1 - i / (0.03 * RATE);
      s[start + i] = 0.6 * env * Math.sin((2 * Math.PI * f * i) / RATE);
    }
  }
  return s;
}

/** Arpejo simples (Lá menor, Fá, Dó, Sol), uma nota a cada 250 ms. */
function tones(seconds: number): Float32Array {
  const chords = [
    [220, 261.63, 329.63],
    [174.61, 220, 261.63],
    [261.63, 329.63, 392],
    [196, 246.94, 293.66],
  ];
  const s = new Float32Array(seconds * RATE);
  const noteLen = 0.25 * RATE;
  for (let n = 0; n * noteLen < s.length; n++) {
    const chord = chords[Math.floor(n / 8) % chords.length]!;
    const f = chord[n % 3]!;
    for (let i = 0; i < noteLen && n * noteLen + i < s.length; i++) {
      const env = Math.exp((-3 * i) / noteLen);
      s[n * noteLen + i] = 0.35 * env * Math.sin((2 * Math.PI * f * i) / RATE);
    }
  }
  return s;
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "click-60.wav"), wav(clickTrack(60)));
writeFileSync(join(outDir, "tones-45.wav"), wav(tones(45)));
console.log(`faixas geradas em ${outDir}`);
