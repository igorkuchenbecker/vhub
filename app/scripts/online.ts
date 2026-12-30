// `npm run online`: põe o vhub no ar com um comando só (ADR 0028). Gera o site, troca o vhub antigo que
// estiver na porta, abre (ou reaproveita) o túnel e só mostra o link quando ele responde de verdade.
// `npm run offline`: fecha o túnel e o servidor desta porta.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { lookup } from "node:dns/promises";
import { existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { get } from "node:https";
import { fileURLToPath } from "node:url";

export interface Proc {
  pid: number;
  cmd: string;
}

/** PID de quem escuta na porta, a partir do `netstat -ano` do Windows (não depende do idioma). */
export function listenerPid(netstat: string, port: number): number | undefined {
  for (const line of netstat.split(/\r?\n/)) {
    const [proto, local, remote, , pid] = line.trim().split(/\s+/);
    if (proto === "TCP" && local?.endsWith(`:${port}`) && /:0$/.test(remote ?? "")) return Number(pid);
  }
  return undefined;
}

/** É o servidor do vhub (`node ... server/main.ts`)? Só esse pode ser encerrado para liberar a porta. */
export const isVhubServer = (cmd: string): boolean => /node(\.exe)?"?\s/i.test(cmd) && /server[\\/]main\.ts/.test(cmd);

/** É um túnel rápido apontando para esta porta? */
export const isTunnelFor = (cmd: string, port: number): boolean =>
  /cloudflared/i.test(cmd) && new RegExp(`--url[= ]"?https?://(localhost|127\\.0\\.0\\.1):${port}(?!\\d)`).test(cmd);

/** Endereço IPv4 numa resposta DNS em JSON; undefined enquanto o nome não foi publicado. */
export function publishedIp(answer: unknown): string | undefined {
  const list = (answer as { Answer?: { type: number; data: string }[] } | null)?.Answer;
  return Array.isArray(list) ? list.find((a) => a.type === 1)?.data : undefined;
}

const win = process.platform === "win32";
const appDir = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const metricsPort = port + 12_000;
const logPath = fileURLToPath(new URL("../data/tunel.log", import.meta.url));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function output(file: string, args: string[]): string {
  try {
    return execFileSync(file, args, { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
}

function processes(): Proc[] {
  if (!win) {
    return output("ps", ["-axo", "pid=,args="]).split("\n").flatMap((l) => {
      const m = /^\s*(\d+)\s+(.*)$/.exec(l);
      return m ? [{ pid: Number(m[1]), cmd: m[2]! }] : [];
    });
  }
  const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-CimInstance Win32_Process -Filter \"Name='node.exe' or Name='cloudflared.exe'\" | Select-Object @{n='pid';e={$_.ProcessId}},@{n='cmd';e={[string]$_.CommandLine}})";
  const json = output("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]).trim();
  return json ? (JSON.parse(json) as Proc[]) : [];
}

function portOwner(): number | undefined {
  if (win) return listenerPid(output("netstat", ["-ano"]), port);
  return Number(output("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"]).trim().split("\n")[0]) || undefined;
}

function stop(pid: number): void {
  try {
    process.kill(pid);
  } catch {
    // já tinha saído
  }
}

async function json(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5_000) });
    return await res.json();
  } catch {
    return null;
  }
}

/** O link responde como vhub? Vai direto ao IP: o DNS do PC não participa nem guarda um "não existe". */
function answers(host: string, ip: string): Promise<boolean> {
  return new Promise((done) => {
    const req = get({ host: ip, servername: host, path: "/api/health", headers: { host }, timeout: 10_000 }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => done(res.statusCode === 200 && body.includes('"ok":true')));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(false));
  });
}

function findCloudflared(): string | undefined {
  if (output("cloudflared", ["--version"])) return "cloudflared";
  // Logo depois do winget, o terminal aberto ainda não enxerga o programa no PATH.
  return ["C:\\Program Files (x86)\\cloudflared\\cloudflared.exe", "C:\\Program Files\\cloudflared\\cloudflared.exe"].find((p) => win && existsSync(p));
}

async function tunnelHost(metrics: number): Promise<string | undefined> {
  const host = ((await json(`http://127.0.0.1:${metrics}/quicktunnel`)) as { hostname?: string } | null)?.hostname;
  return host || undefined;
}

/** Reaproveita o túnel aberto (o link não muda) ou abre um que continua vivo quando o servidor reinicia. */
async function openTunnel(bin: string, procs: Proc[]): Promise<string | undefined> {
  const tunnels = procs.filter((p) => /cloudflared/i.test(p.cmd));
  if (tunnels.some((p) => isTunnelFor(p.cmd, port))) {
    // As portas 20241+ são as padrão do cloudflared; só dá para saber de quem são se houver um túnel só.
    const ports = tunnels.length === 1 ? [metricsPort, 20241, 20242, 20243, 20244, 20245] : [metricsPort];
    for (const p of ports) {
      const host = await tunnelHost(p);
      if (host) {
        console.log("Túnel que já estava aberto reaproveitado: o link continua o mesmo.");
        return host;
      }
    }
  }
  mkdirSync(fileURLToPath(new URL("../data", import.meta.url)), { recursive: true });
  const log = openSync(logPath, "w");
  const args = ["tunnel", "--no-autoupdate", "--metrics", `127.0.0.1:${metricsPort}`, "--url", `http://localhost:${port}`];
  const child = spawn(bin, args, { detached: true, windowsHide: true, stdio: ["ignore", log, log] });
  let dead = false;
  child.on("error", () => (dead = true));
  child.on("exit", () => (dead = true));
  child.unref();
  for (let i = 0; i < 40 && !dead; i++) {
    const host = await tunnelHost(metricsPort);
    if (host) return host;
    await sleep(1_000);
  }
  return undefined;
}

async function waitForLink(host: string): Promise<void> {
  const start = Date.now();
  let warned = 0;
  while (Date.now() - start < 20 * 60_000) {
    const ip = publishedIp(await json(`https://1.1.1.1/dns-query?name=${host}&type=A`));
    if (ip && (await answers(host, ip))) {
      console.log(`\n  NO AR: https://${host}\n`);
      console.log("  Pode reiniciar com `npm run online`: o link continua o mesmo. Para fechar tudo: `npm run offline`.");
      if (!(await lookup(host).catch(() => null))) {
        console.log("  Aviso: o DNS da sua internet ainda não acha esse link. Para os outros ele já abre. No seu navegador,");
        console.log("  ligue o DNS sobre HTTPS (Cloudflare) ou espere alguns minutos.");
      }
      return;
    }
    const min = Math.floor((Date.now() - start) / 60_000);
    if (min >= warned) {
      console.log(`Esperando a Cloudflare publicar o link (${min} min). Costuma levar de segundos a 15 min; não reinicie.`);
      warned = min + 1;
    }
    await sleep(10_000);
  }
  console.log("O link não respondeu em 20 min. Rode `npm run offline` e depois `npm run online` para pedir outro.");
}

async function online(): Promise<void> {
  const owner = portOwner();
  const procs = processes();
  const old = procs.find((p) => p.pid === owner);
  if (owner && !(old && isVhubServer(old.cmd))) {
    console.error(`A porta ${port} está com outro programa (PID ${owner}), que não é o vhub. Feche-o e tente de novo.`);
    process.exit(1);
  }
  const bin = findCloudflared();
  if (!bin) {
    console.error("Falta o cloudflared. Instale uma vez: winget install --id Cloudflare.cloudflared");
    process.exit(1);
  }
  // O túnel vem antes do build: a espera da Cloudflare corre junto.
  const host = await openTunnel(bin, procs);
  const build = spawn("npm run build", { cwd: appDir, stdio: "inherit", shell: true });
  const built = await new Promise<number | null>((r) => build.on("exit", r));
  if (built !== 0) {
    console.error("O site não foi gerado (erro acima). O vhub que já estava aberto continua no ar.");
    process.exit(1);
  }
  if (owner) {
    console.log("Encerrando o vhub que estava aberto nesta porta (as salas estão guardadas).");
    stop(owner);
    for (let i = 0; i < 20 && portOwner(); i++) await sleep(250);
  }
  const server: ChildProcess = spawn(process.execPath, ["--env-file-if-exists=.env", "server/main.ts", "--public"], {
    cwd: appDir,
    stdio: "inherit",
    env: { ...process.env, VHUB_ONLINE: "1" },
  });
  server.on("exit", (code) => process.exit(code ?? 0));
  // Ctrl+C chega também ao servidor, que guarda as salas e sai; aqui só se espera por ele.
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => server.kill());
  if (host) return waitForLink(host);
  console.error(`O túnel não abriu. O vhub segue em http://localhost:${port}. Fim do registro (${logPath}):`);
  console.error(readFileSync(logPath, "utf8").trim().split("\n").slice(-5).join("\n"));
}

function offline(): void {
  const procs = processes();
  const owner = portOwner();
  const targets = procs.filter((p) => isTunnelFor(p.cmd, port) || (p.pid === owner && isVhubServer(p.cmd)));
  for (const p of targets) stop(p.pid);
  console.log(targets.length ? "Fora do ar: túnel e servidor fechados. O próximo `npm run online` terá um link novo." : "Nada do vhub aberto nesta porta.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--fechar")) offline();
  else await online();
}
