// Cosméticos da loja (plano de XP e loja; ADR 0012). Cada item ocupa um slot do bicho. Os acessórios
// grátis de sempre (gorro, boné, óculos) seguem em `Profile.accessory`; um item de cabeça da loja,
// quando equipado, fica no lugar deles. Arte original do vhub, desenhada por código em web/cosmetics-art.ts.

export const SLOTS = ["head", "back", "aura", "pet", "nameplate"] as const;
export type Slot = (typeof SLOTS)[number];

export const RARITIES = ["comum", "raro", "épico", "lendário"] as const;
export type Rarity = (typeof RARITIES)[number];

export interface CosmeticItem {
  id: string;
  slot: Slot;
  name: string;
  rarity: Rarity;
  /** Preço em pontos (1 ponto por XP ganho; gastar não baixa o nível). */
  price: number;
  minLevel: number;
}

const item = (id: string, slot: Slot, name: string, rarity: Rarity): CosmeticItem => {
  const [price, minLevel] = { comum: [100, 1], raro: [400, 5], épico: [1200, 10], lendário: [3000, 15] }[rarity] as [number, number];
  return { id, slot, name, rarity, price, minLevel };
};

/** Primeira leva: 12 itens, preço fixo, sem caixa surpresa. */
export const COSMETICS: readonly CosmeticItem[] = [
  item("party-hat", "head", "Chapéu de festa", "comum"),
  item("horns", "head", "Chifrinhos", "raro"),
  item("crown", "head", "Coroa", "épico"),
  item("halo", "head", "Auréola neon", "lendário"),
  item("cape", "back", "Capa", "comum"),
  item("bat-wings", "back", "Asas de morcego", "raro"),
  item("angel-wings", "back", "Asas de anjo neon", "épico"),
  item("neon-aura", "aura", "Aura neon", "raro"),
  item("star-aura", "aura", "Aura de estrelas", "lendário"),
  item("pet-frog", "pet", "Sapinho", "épico"),
  item("pet-ufo", "pet", "Disco voador", "lendário"),
  item("gold-name", "nameplate", "Nome dourado", "comum"),
];

export const COSMETIC_BY_ID: ReadonlyMap<string, CosmeticItem> = new Map(COSMETICS.map((c) => [c.id, c]));

export const SLOT_PT: Record<Slot, string> = { head: "Cabeça", back: "Costas", aura: "Aura", pet: "Pet", nameplate: "Nome" };

/** Um item por slot; slot ausente = nada equipado. */
export type Equipped = Partial<Record<Slot, string>>;

/** Mantém só itens que existem, no slot certo e que a pessoa tem. */
export function cleanEquipped(input: unknown, owned: ReadonlySet<string>): Equipped {
  const out: Equipped = {};
  if (typeof input !== "object" || input === null) return out;
  for (const slot of SLOTS) {
    const id = (input as Record<string, unknown>)[slot];
    if (typeof id !== "string") continue;
    const it = COSMETIC_BY_ID.get(id);
    if (it && it.slot === slot && owned.has(id)) out[slot] = id;
  }
  return out;
}

/** Formato válido (sem olhar posse): só ids conhecidos no slot certo. */
export function equippedShapeOk(input: unknown): boolean {
  if (input === undefined) return true;
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  for (const [slot, id] of Object.entries(input as Record<string, unknown>)) {
    const it = typeof id === "string" ? COSMETIC_BY_ID.get(id) : undefined;
    if (!it || it.slot !== slot) return false;
  }
  return true;
}
