// `npm run dev` em qualquer sistema (Windows, macOS, Linux): gera as faixas de teste e sobe
// o servidor e o cliente juntos. Ctrl+C encerra os dois.
import { spawn, type ChildProcess } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const children: ChildProcess[] = [];

function run(script: string): ChildProcess {
  // shell: true é necessário para npm.cmd no Windows; os argumentos são fixos (sem entrada externa).
  const child = spawn(npm, ["run", script], { stdio: "inherit", shell: process.platform === "win32" });
  children.push(child);
  return child;
}

function stopAll(code = 0): void {
  for (const c of children) if (!c.killed) c.kill();
  process.exit(code);
}

const gen = run("gen:audio");
gen.on("exit", (code) => {
  if (code !== 0) return stopAll(code ?? 1);
  for (const script of ["server", "web"]) {
    run(script).on("exit", (c) => stopAll(c ?? 0));
  }
});
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
