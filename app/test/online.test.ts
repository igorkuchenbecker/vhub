// `npm run online` (ADR 0028): só encerra o que é do vhub e só anuncia o link publicado.
import { describe, expect, it } from "vitest";
import { isTunnelFor, isVhubServer, listenerPid, publishedIp } from "../scripts/online.ts";

describe("npm run online", () => {
  it("acha quem escuta na porta exata, em qualquer idioma do Windows", () => {
    const out = [
      "  Proto  Endereço local         Endereço externo       Estado          PID",
      "  TCP    127.0.0.1:18787        0.0.0.0:0              LISTENING       11",
      "  TCP    127.0.0.1:8787         127.0.0.1:50000        ESTABLISHED     22",
      "  TCP    127.0.0.1:8787         0.0.0.0:0              ESCUTANDO       33",
    ].join("\r\n");
    expect(listenerPid(out, 8787)).toBe(33);
    expect(listenerPid(out, 9999)).toBeUndefined();
  });

  it("só reconhece como vhub o servidor do vhub", () => {
    expect(isVhubServer("node  --env-file-if-exists=.env server/main.ts --public")).toBe(true);
    expect(isVhubServer('"C:\\Program Files\\nodejs\\node.exe" --env-file-if-exists=.env server/main.ts --public')).toBe(true);
    expect(isVhubServer("node outro/app.js")).toBe(false);
    expect(isVhubServer("notepad server/main.ts")).toBe(false);
  });

  it("só reaproveita ou fecha o túnel desta porta", () => {
    const cmd = '"C:\\Program Files (x86)\\cloudflared\\cloudflared.exe" tunnel --url http://localhost:8787';
    expect(isTunnelFor(cmd, 8787)).toBe(true);
    expect(isTunnelFor(cmd, 878)).toBe(false);
    expect(isTunnelFor(cmd, 8799)).toBe(false);
    expect(isTunnelFor("cloudflared tunnel run meu-site", 8787)).toBe(false);
  });

  it("não dá o link como publicado enquanto o DNS diz que não existe", () => {
    expect(publishedIp({ Status: 3 })).toBeUndefined();
    expect(publishedIp(null)).toBeUndefined();
    expect(publishedIp({ Status: 0, Answer: [{ type: 1, data: "104.16.230.132" }] })).toBe("104.16.230.132");
  });
});
