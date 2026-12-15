import { describe, expect, it } from "vitest";
import { ACCESSORIES, COLORS, DEFAULT_COLOR, SPECIES } from "../shared/protocol.ts";
import { cleanProfile, MAX_NAME, validateProfile } from "../shared/validate.ts";
import { HEAD_Y, headViewBox } from "../web/characters.ts";

describe("validação de perfil", () => {
  it("aceita opções permitidas, normaliza espaços e maiúsculas na cor", () => {
    expect(
      validateProfile({
        name: "  Ana   Clara  ",
        color: "#FF7A6B",
        species: "fox",
        accessory: "goggles",
      }),
    ).toEqual({
      name: "Ana Clara",
      color: "#ff7a6b",
      species: "fox",
      accessory: "goggles",
    });

    const exactMax = "a".repeat(MAX_NAME);
    expect(
      validateProfile({
        name: exactMax,
        color: COLORS[0],
        species: SPECIES[0],
        accessory: ACCESSORIES[0],
      }),
    )?.toMatchObject({ name: exactMax });
  });

  it("recusa nome vazio, com controles ou acima do máximo e opções fora da lista permitida", () => {
    const base = { name: "Ana", color: COLORS[0], species: "cat", accessory: "cap" };
    expect(validateProfile(null)).toBeNull();
    expect(validateProfile("Ana")).toBeNull();
    expect(validateProfile({ ...base, name: "" })).toBeNull();
    expect(validateProfile({ ...base, name: "   \n\t  " })).toBeNull();
    expect(validateProfile({ ...base, name: "\u0000\u0007" })).toBeNull();
    expect(validateProfile({ ...base, name: "x".repeat(MAX_NAME + 1) })).toBeNull();
    expect(validateProfile({ ...base, color: "#123456" })).toBeNull();
    expect(validateProfile({ ...base, color: "#ff00aa" })).toBeNull();
    expect(validateProfile({ ...base, color: "red" })).toBeNull();
    expect(validateProfile({ ...base, species: "dragon" })).toBeNull();
    expect(validateProfile({ ...base, accessory: "crown" })).toBeNull();
  });

  it("cleanProfile higieniza e aplica padrões seguros para entrada e localStorage", () => {
    expect(
      cleanProfile({
        name: "   \u0000  ",
        color: "#123456",
        species: "dragão",
        accessory: "coroa",
      }),
    ).toEqual({
      name: "anônimo",
      color: DEFAULT_COLOR,
      species: "kid",
      accessory: "none",
    });

    expect(
      cleanProfile({
        name: `  ${"z".repeat(MAX_NAME + 10)}  `,
        color: "#FFD36B",
        species: "penguin",
        accessory: "beanie",
      }),
    ).toEqual({
      name: "z".repeat(MAX_NAME),
      color: "#ffd36b",
      species: "penguin",
      accessory: "beanie",
    });
  });
});

describe("recorte de rostinho dos personagens", () => {
  it("define HEAD_Y e um viewBox quadrado acima do chão para todas as espécies", () => {
    for (const species of SPECIES) {
      expect(typeof HEAD_Y[species]).toBe("number");
      const parts = headViewBox(species).split(" ").map(Number);
      expect(parts).toHaveLength(4);
      const [, y, w, h] = parts as [number, number, number, number];
      expect(w).toBe(h);
      expect(w).toBeGreaterThan(0);
      // Fica acima dos pés/sombra em y >= 0
      expect(y + h).toBeLessThan(0);
    }
  });
});
