// Personagens simulados para o PoC 3: entram, andam para destinos aleatórios,
// votam, reagem, falam de vez em quando e caem de propósito.
// Uso: node 03-avatars/bots.ts [quantidade] [url]
import { WebSocket } from "ws";
import { ACCESSORIES, PROTOCOL_VERSION, SPECIES } from "../shared/protocol.ts";
import { clampDestination } from "../shared/space.ts";

const COUNT = Number(process.argv[2] ?? 29);
const URL_ = process.argv[3] ?? "ws://localhost:8787/ws";
const COLORS = ["#c9a7ff", "#ff7a6b", "#4ef0a0", "#ffd36b", "#6bc7ff", "#ff9bd2"];
const NAMES = ["Polvinho", "Bia", "Caveirão", "Cogu", "Corvo", "Nina", "Theo", "Lu", "Zé", "Mai", "Kiko", "Duda", "Rafa", "Gabi", "Leo"];
const LINES = ["que som!", "bem-vindo!", "essa é boa", "mais uma dessa", "🔥", "alguém conhece?"];
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function bot(i: number): void {
  let memberId: string | undefined;
  const profile = { name: `${pick(NAMES)}${i}`, color: pick(COLORS), species: pick(SPECIES), accessory: pick(ACCESSORIES) };
  const connect = () => {
    const ws = new WebSocket(URL_);
    const timers: NodeJS.Timeout[] = [];
    const send = (m: unknown) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
    ws.on("open", () => send({ type: "hello", protocol: PROTOCOL_VERSION, ...profile, memberId }));
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type !== "welcome") return;
      memberId = msg.memberId;
      const walk = () => {
        let d = null;
        while (!d) d = clampDestination(rand(30, 930), rand(130, 580));
        send({ type: "move", ...d });
        timers.push(setTimeout(walk, rand(2000, 5000)));
      };
      timers.push(setTimeout(walk, rand(0, 2000)));
      timers.push(setInterval(() => {
        const r = Math.random();
        if (r < 0.3) send({ type: "vote", vote: Math.random() < 0.8 ? "woot" : "meh" });
        else if (r < 0.45) send({ type: "react", emoji: pick(["❤️", "🔥", "👏", "🎵"]) });
        else if (r < 0.5) send({ type: "chat", text: pick(LINES) });
      }, rand(6000, 12000)));
      // De vez em quando, uma queda de 3 a 8 s.
      if (Math.random() < 0.2) timers.push(setTimeout(() => ws.close(), rand(15_000, 40_000)));
    });
    ws.on("close", () => {
      timers.forEach((t) => clearTimeout(t));
      setTimeout(connect, rand(3000, 8000));
    });
    ws.on("error", () => undefined);
  };
  setTimeout(connect, i * 80);
}

for (let i = 0; i < COUNT; i++) bot(i);
console.log(`${COUNT} bots conectando em ${URL_}`);
