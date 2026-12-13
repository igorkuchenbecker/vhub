import { describe, expect, it } from "vitest";
import { wrapBubble } from "../web/speech.ts";

describe("balão de fala", () => {
  it("mantém mensagem curta numa linha só", () => {
    expect(wrapBubble("oi gente!")).toEqual(["oi gente!"]);
  });

  it("quebra por palavras sem passar do limite", () => {
    const lines = wrapBubble("essa música é muito boa, alguém sabe o nome do artista?");
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect([...l].length).toBeLessThanOrEqual(26);
    expect(lines.join(" ")).toBe("essa música é muito boa, alguém sabe o nome do artista?");
  });

  it("corta palavra gigante e limita a 3 linhas com reticências", () => {
    const lines = wrapBubble("k".repeat(200));
    expect(lines).toHaveLength(3);
    expect(lines[2]!.endsWith("…")).toBe(true);
    for (const l of lines) expect([...l].length).toBeLessThanOrEqual(26);
  });

  it("junta espaços repetidos e ignora texto vazio", () => {
    expect(wrapBubble("  a    b  ")).toEqual(["a b"]);
    expect(wrapBubble("   ")).toEqual([]);
  });

  it("conta emoji como um caractere", () => {
    expect(wrapBubble("🔥".repeat(10))).toEqual(["🔥".repeat(10)]);
  });
});
