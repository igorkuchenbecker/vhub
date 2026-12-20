// Móveis da sala (ADR 0016): comprados na loja com pontos, guardados no perfil e colocados na grade
// isométrica. Arte original do vhub, desenhada por código em web/furni-art.ts.
import { BOOTH, GRID, hasWalls, inBooth, inShape, onStage, type RoomShape, type Tile } from "./iso.ts";

export const FURNI_KINDS = [
  "pufe", "sofa", "mesinha", "caixa", "lava", "planta", "tapete", "globo",
  // Paredes e pisos (ADR 0025): itens de parede, papéis de parede e pisos.
  "janela", "quadro-vinil", "quadro-onda", "letreiro",
  "papel-listras", "papel-estrelas", "papel-tijolo", "papel-ondas",
  "piso-madeira", "piso-xadrez", "piso-neon", "piso-grama",
] as const;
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
  /**
   * Onde vai (ADR 0025). floor: no chão, como sempre. wall: pendurado numa das paredes do fundo (w é a
   * largura na parede). wallpaper / flooring: cobre as paredes / o piso da sala inteira (um de cada por sala).
   */
  place: FurniPlace;
}

export type FurniPlace = "floor" | "wall" | "wallpaper" | "flooring";

const def = (kind: FurniKind, name: string, price: number, minLevel: number, w: number, d: number, seat = false, flat = false, place: FurniPlace = "floor"): FurniDef =>
  ({ kind, name, price, minLevel, w, d, seat, flat, place });
const wallItem = (kind: FurniKind, name: string, price: number, minLevel: number, w: number) => def(kind, name, price, minLevel, w, 1, false, false, "wall");
const cover = (kind: FurniKind, name: string, price: number, minLevel: number, place: "wallpaper" | "flooring") => def(kind, name, price, minLevel, 1, 1, false, false, place);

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
  wallItem("janela", "Janela da cidade", 120, 1, 1),
  wallItem("quadro-vinil", "Quadro de vinil", 80, 1, 1),
  wallItem("quadro-onda", "Quadro do pôr do sol", 90, 1, 1),
  wallItem("letreiro", "Letreiro neon", 250, 3, 2),
  cover("papel-listras", "Papel de parede listrado", 150, 1, "wallpaper"),
  cover("papel-estrelas", "Papel de parede céu estrelado", 200, 2, "wallpaper"),
  cover("papel-tijolo", "Papel de parede tijolinho", 150, 1, "wallpaper"),
  cover("papel-ondas", "Papel de parede de ondas", 250, 3, "wallpaper"),
  cover("piso-madeira", "Piso de madeira", 150, 1, "flooring"),
  cover("piso-xadrez", "Piso xadrez", 150, 1, "flooring"),
  cover("piso-neon", "Carpete neon", 250, 3, "flooring"),
  cover("piso-grama", "Grama sintética", 120, 1, "flooring"),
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

export const placeOf = (kind: FurniKind): FurniPlace => FURNI_BY_KIND.get(kind)?.place ?? "floor";
/** Papel de parede ou piso: não tem lugar na grade, vale para a sala toda. */
export const isCover = (kind: FurniKind) => placeOf(kind) === "wallpaper" || placeOf(kind) === "flooring";

/** Ladrilhos do chão que o móvel ocupa (itens de parede, papéis e pisos não ocupam nenhum). */
export function footprint(f: Pick<PlacedFurni, "kind" | "x" | "y" | "rot">): Tile[] {
  if (placeOf(f.kind) !== "floor") return [];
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
  /** Formato da sala (ADR 0026): diz quais ladrilhos existem e onde fica o palco elevado. */
  shape?: RoomShape;
}

export const tileKey = (x: number, y: number) => y * GRID.cols + x;

export function floorMap(furni: Iterable<PlacedFurni>, ignoreId?: string, shape?: RoomShape): FloorMap {
  const map: FloorMap = { solid: new Set(), seats: new Map(), taken: new Set(), rugs: new Set(), ...(shape ? { shape } : {}) };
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
  return inShape(map.shape, x, y) && !inBooth(x, y) && !map.solid.has(tileKey(x, y));
}

/**
 * Itens de parede (ADR 0025). rot 0 = parede da direita (ao longo de x, y = 0); rot 1 = parede da esquerda
 * (ao longo de y, x = 0). A posição na parede começa depois do palco (atrás dele fica o telão).
 */
export const WALL_START = BOOTH.w;

export interface WallSlot {
  rot: Rot;
  /** Posição ao longo da parede, em ladrilhos. */
  pos: number;
}

/** Posições de parede que o item ocupa, como "rot:pos". */
export function wallSpan(f: Pick<PlacedFurni, "kind" | "x" | "y" | "rot">): string[] {
  if (placeOf(f.kind) !== "wall") return [];
  const w = FURNI_BY_KIND.get(f.kind)!.w;
  const start = f.rot === 0 ? f.x : f.y;
  return Array.from({ length: w }, (_, i) => `${f.rot}:${start + i}`);
}

/** Onde fica, na grade, um item de parede posto em `slot` (o canto de trás do item). */
export function wallSpot(slot: WallSlot): { x: number; y: number; rot: Rot } {
  return slot.rot === 0 ? { x: slot.pos, y: 0, rot: 0 } : { x: 0, y: slot.pos, rot: 1 };
}

/** Cabe este item de parede aqui? Na parede certa, depois do palco e sem encostar em outro. */
export function canHang(furni: Iterable<PlacedFurni>, kind: FurniKind, x: number, y: number, rot: Rot, ignoreId?: string, shape?: RoomShape): boolean {
  const d = FURNI_BY_KIND.get(kind);
  if (!d || d.place !== "wall" || (rot !== 0 && rot !== 1) || !hasWalls(shape)) return false;
  const pos = rot === 0 ? x : y;
  const other = rot === 0 ? y : x;
  const len = rot === 0 ? GRID.cols : GRID.rows;
  if (!Number.isInteger(pos) || other !== 0 || pos < WALL_START || pos + d.w > len) return false;
  const used = new Set<string>();
  for (const f of furni) if (f.id !== ignoreId) for (const k of wallSpan(f)) used.add(k);
  return wallSpan({ kind, x, y, rot }).every((k) => !used.has(k));
}

/** Papel de parede e piso que a sala está usando (o último colocado de cada). */
export function coversOf(furni: Iterable<PlacedFurni>): { wallpaper?: PlacedFurni; flooring?: PlacedFurni } {
  const out: { wallpaper?: PlacedFurni; flooring?: PlacedFurni } = {};
  for (const f of furni) {
    const p = placeOf(f.kind);
    if (p === "wallpaper" || p === "flooring") out[p] = f;
  }
  return out;
}

/**
 * Cabe aqui? Móvel de chão: dentro da grade, fora da cabine e sem encostar em outro da mesma camada.
 * Item de parede: ver canHang (precisa da lista da sala, então aqui só confere o formato). Papel e piso:
 * sempre em (0, 0), rot 0; quem troca o que já estava é a sala.
 */
export function canPlace(map: FloorMap, kind: FurniKind, x: number, y: number, rot: Rot): boolean {
  const d = FURNI_BY_KIND.get(kind);
  if (!d || (rot !== 0 && rot !== 1)) return false;
  if (d.place === "wallpaper" || d.place === "flooring") return x === 0 && y === 0 && rot === 0 && (d.place === "flooring" || hasWalls(map.shape));
  if (d.place === "wall") return hasWalls(map.shape);
  for (const t of footprint({ kind, x, y, rot })) {
    if (!inShape(map.shape, t.x, t.y) || inBooth(t.x, t.y) || onStage(map.shape, t.x, t.y)) return false;
    const k = tileKey(t.x, t.y);
    if (d.flat ? map.rugs.has(k) : map.taken.has(k)) return false;
  }
  return true;
}

/** Ordem de desenho: quem está mais à frente (maior x + y do canto da frente) vai por cima. */
export function furniDepth(f: Pick<PlacedFurni, "kind" | "x" | "y" | "rot">): number {
  if (placeOf(f.kind) !== "floor") return -1;
  const { w, d } = size(f.kind, f.rot);
  return f.x + w - 1 + (f.y + d - 1);
}

/**
 * Móvel na troca: "f:TIPO:ID", com o id da linha em furni_items. O tipo vai junto para o outro lado ver
 * o que recebe; o servidor confere que bate com o banco. Sem o prefixo, é um cosmético.
 */
export const isFurniItem = (item: string) => item.startsWith("f:");
export const furniId = (item: string) => item.split(":").slice(2).join(":");
