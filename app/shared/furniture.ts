// Móveis da sala (ADR 0016): comprados na loja com pontos, guardados no perfil e colocados na grade
// isométrica. Arte original do vhub, desenhada por código em web/furni-art.ts.
import { GRID, inBooth, inGrid, type Tile } from "./iso.ts";

export const FURNI_KINDS = ["pufe", "sofa", "mesinha", "caixa", "lava", "planta", "tapete", "globo"] as const;
export type FurniKind = (typeof FURNI_KINDS)[number];

export interface FurniDef {
  kind: FurniKind;
  name: string;
  /** Preço em pontos (os mesmos da loja de cosméticos); pode comprar mais de um. */
  price: number;
  minLevel: number;
  /** Tamanho em ladrilhos com rot 0: w ao longo de x, d ao longo de y. rot 1 troca os dois. */
  w: number;
  d: number;
  /** Dá para sentar: andar até ele senta, virado para a frente do móvel. */
  seat: boolean;
  /** Fica no chão (tapete): dá para andar e pôr outros móveis por cima. */
  flat: boolean;
}

const def = (kind: FurniKind, name: string, price: number, minLevel: number, w: number, d: number, seat = false, flat = false): FurniDef =>
  ({ kind, name, price, minLevel, w, d, seat, flat });

/** Primeira leva: preço fixo, sem caixa surpresa. */
export const FURNITURE: readonly FurniDef[] = [
  def("pufe", "Pufe", 60, 1, 1, 1, true),
  def("sofa", "Sofá neon", 180, 2, 2, 1, true),
  def("mesinha", "Mesinha", 80, 1, 1, 1),
  def("planta", "Planta", 60, 1, 1, 1),
  def("lava", "Luminária de lava", 120, 2, 1, 1),
  def("caixa", "Caixa de som", 150, 3, 1, 1),
  def("tapete", "Tapete", 100, 1, 2, 2, false, true),
  def("globo", "Globo espelhado", 400, 5, 1, 1),
];

export const FURNI_BY_KIND: ReadonlyMap<string, FurniDef> = new Map(FURNITURE.map((f) => [f.kind, f]));

export type Rot = 0 | 1;

/** Móvel colocado numa sala. O id é o mesmo do item guardado no perfil (tabela furni_items). */
export interface PlacedFurni {
  id: string;
  kind: FurniKind;
  /** Etiqueta de quem é dono (resumo do id do perfil; o mesmo valor de Member.tag). */
  owner: string;
  ownerName: string;
  /** Ladrilho do canto de trás (menor x e menor y). */
  x: number;
  y: number;
  rot: Rot;
}

/** Móvel guardado no inventário de quem comprou (fora de qualquer sala quando roomId é null). */
export interface StoredFurni {
  id: string;
  kind: FurniKind;
  roomId: string | null;
}

export const MAX_FURNI_PER_ROOM = 60;
export const MAX_FURNI_PER_OWNER_IN_ROOM = 20;
export const MAX_FURNI_OWNED = 60;

export function size(kind: FurniKind, rot: Rot): { w: number; d: number } {
  const f = FURNI_BY_KIND.get(kind)!;
  return rot === 1 ? { w: f.d, d: f.w } : { w: f.w, d: f.d };
}

/** Ladrilhos que o móvel ocupa. */
export function footprint(f: Pick<PlacedFurni, "kind" | "x" | "y" | "rot">): Tile[] {
  const { w, d } = size(f.kind, f.rot);
  const out: Tile[] = [];
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < d; dy++) out.push({ x: f.x + dx, y: f.y + dy });
  return out;
}

/** Para que lado da tela olha quem senta: rot 0 olha para baixo-esquerda (−1), rot 1 para baixo-direita (+1). */
export function seatFacing(rot: Rot): -1 | 1 {
  return rot === 0 ? -1 : 1;
}

/** O que existe em cada ladrilho da sala, para andar, sentar e colocar móveis. */
export interface FloorMap {
  /** Ladrilho com móvel que não dá para atravessar (mesa, planta…). */
  solid: Set<number>;
  /** Ladrilho de assento: id do móvel. */
  seats: Map<number, PlacedFurni>;
  /** Ladrilho com móvel de pé (não tapete): não cabe outro. */
  taken: Set<number>;
  /** Ladrilho com tapete: não cabe outro tapete. */
  rugs: Set<number>;
}

export const tileKey = (x: number, y: number) => y * GRID.cols + x;

export function floorMap(furni: Iterable<PlacedFurni>, ignoreId?: string): FloorMap {
  const map: FloorMap = { solid: new Set(), seats: new Map(), taken: new Set(), rugs: new Set() };
  for (const f of furni) {
    if (f.id === ignoreId) continue;
    const d = FURNI_BY_KIND.get(f.kind);
    if (!d) continue;
    for (const t of footprint(f)) {
      const k = tileKey(t.x, t.y);
      if (d.flat) map.rugs.add(k);
      else {
        map.taken.add(k);
        if (d.seat) map.seats.set(k, f);
        else map.solid.add(k);
      }
    }
  }
  return map;
}

/** Dá para andar por este ladrilho? (assentos e tapetes sim; cabine e móveis sólidos não.) */
export function walkable(map: FloorMap, x: number, y: number): boolean {
  return inGrid(x, y) && !inBooth(x, y) && !map.solid.has(tileKey(x, y));
}

/** Cabe este móvel aqui? Dentro da grade, fora da cabine e sem encostar em outro do mesmo tipo de camada. */
export function canPlace(map: FloorMap, kind: FurniKind, x: number, y: number, rot: Rot): boolean {
  const d = FURNI_BY_KIND.get(kind);
  if (!d || (rot !== 0 && rot !== 1)) return false;
  for (const t of footprint({ kind, x, y, rot })) {
    if (!inGrid(t.x, t.y) || inBooth(t.x, t.y)) return false;
    const k = tileKey(t.x, t.y);
    if (d.flat ? map.rugs.has(k) : map.taken.has(k)) return false;
  }
  return true;
}

/** Ordem de desenho: quem está mais à frente (maior x + y do canto da frente) vai por cima. */
export function furniDepth(f: Pick<PlacedFurni, "kind" | "x" | "y" | "rot">): number {
  const { w, d } = size(f.kind, f.rot);
  return f.x + w - 1 + (f.y + d - 1);
}

/**
 * Móvel na troca: "f:TIPO:ID", com o id da linha em furni_items. O tipo vai junto para o outro lado ver
 * o que recebe; o servidor confere que bate com o banco. Sem o prefixo, é um cosmético.
 */
export const isFurniItem = (item: string) => item.startsWith("f:");
export const furniId = (item: string) => item.split(":").slice(2).join(":");
