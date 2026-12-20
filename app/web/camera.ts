// Câmera da sala (ADR 0022): zoom e arrastar a cena, pensado para o celular. Muda só o viewBox do SVG,
// então tudo na cena (bichos, móveis, balões) acompanha. O telão fica fora do SVG e não se mexe.
// Pinça com dois dedos ou roda do mouse dá zoom; com zoom, arrastar com um dedo move a sala.
// Um arrasto não vira clique (não anda nem abre perfil). Botões +, − e "ver tudo" para quem não usa gesto.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
/** Quanto o dedo anda antes de virar arrasto (px da tela). */
const DRAG_PX = 8;
/** Depois que a pessoa arrasta, a câmera não segue o próprio bicho por este tempo. */
const HANDS_OFF_MS = 4000;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Caixa visível para um zoom e um centro, sem sair da cena inteira (`base`). */
export function viewFor(base: Box, zoom: number, cx: number, cy: number): Box {
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const w = base.w / z;
  const h = base.h / z;
  return {
    x: clamp(cx - w / 2, base.x, base.x + base.w - w),
    y: clamp(cy - h / 2, base.y, base.y + base.h - h),
    w,
    h,
  };
}

/** Novo zoom e centro para que o ponto (px, py) da cena fique parado sob o dedo ao mudar o zoom. */
export function zoomAround(base: Box, view: Box, zoom: number, px: number, py: number): { zoom: number; cx: number; cy: number } {
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const w = base.w / z;
  const h = base.h / z;
  // Fração do ponto dentro da vista atual se mantém na vista nova.
  const fx = (px - view.x) / view.w;
  const fy = (py - view.y) / view.h;
  return { zoom: z, cx: px - fx * w + w / 2, cy: py - fy * h + h / 2 };
}

export interface Camera {
  /** Segue um ponto da cena (o próprio bicho) quando ele sai do miolo da vista, se houver zoom. */
  follow(x: number, y: number): void;
  zoom(): number;
}

export function mountCamera(svg: SVGSVGElement, controls?: { zoomIn: HTMLElement; zoomOut: HTMLElement; reset: HTMLElement }): Camera {
  const vb = svg.viewBox.baseVal;
  const base: Box = { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
  let z = 1;
  let cx = base.x + base.w / 2;
  let cy = base.y + base.h / 2;
  let view = base;
  let handsOffUntil = 0;

  function apply(): void {
    view = viewFor(base, z, cx, cy);
    // O centro guardado é o da vista já presa na cena, para o próximo arrasto não "grudar" na borda.
    cx = view.x + view.w / 2;
    cy = view.y + view.h / 2;
    svg.setAttribute("viewBox", `${view.x.toFixed(1)} ${view.y.toFixed(1)} ${view.w.toFixed(1)} ${view.h.toFixed(1)}`);
    svg.classList.toggle("zoomed", z > 1.001);
    if (controls) {
      controls.zoomOut.toggleAttribute("disabled", z <= MIN_ZOOM + 0.001);
      controls.zoomIn.toggleAttribute("disabled", z >= MAX_ZOOM - 0.001);
      controls.reset.hidden = z <= 1.001;
    }
  }

  /** Ponto da tela -> ponto da cena. */
  function toScene(clientX: number, clientY: number): { x: number; y: number } {
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  }

  function zoomTo(next: number, px: number, py: number): void {
    const r = zoomAround(base, view, next, px, py);
    z = r.zoom;
    cx = r.cx;
    cy = r.cy;
    apply();
  }

  // Ponteiros na tela: um dedo arrasta (com zoom), dois fazem pinça.
  const pointers = new Map<number, { x: number; y: number }>();
  let start: { x: number; y: number } | null = null;
  let dragging = false;
  let suppressClick = false;
  let pinch: { dist: number; zoom: number } | null = null;

  const dist = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const mid = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
  };

  svg.addEventListener("pointerdown", (ev) => {
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size === 1) {
      start = { x: ev.clientX, y: ev.clientY };
      dragging = false;
    }
    if (pointers.size === 2) {
      pinch = { dist: dist(), zoom: z };
      dragging = true; // dois dedos nunca viram clique
    }
  });

  svg.addEventListener("pointermove", (ev) => {
    const prev = pointers.get(ev.pointerId);
    if (!prev) return;
    const now = { x: ev.clientX, y: ev.clientY };
    pointers.set(ev.pointerId, now);
    if (pointers.size >= 2 && pinch) {
      const d = dist();
      if (pinch.dist > 0 && d > 0) {
        const m = mid();
        const p = toScene(m.x, m.y);
        zoomTo((pinch.zoom * d) / pinch.dist, p.x, p.y);
        handsOffUntil = Date.now() + HANDS_OFF_MS;
      }
      return;
    }
    if (!start || z <= 1.001) return;
    if (!dragging && Math.hypot(now.x - start.x, now.y - start.y) < DRAG_PX) return;
    if (!dragging) {
      dragging = true;
      svg.setPointerCapture?.(ev.pointerId);
    }
    // Arrasta: o ponto sob o dedo acompanha o dedo.
    const a = toScene(prev.x, prev.y);
    const b = toScene(now.x, now.y);
    cx -= b.x - a.x;
    cy -= b.y - a.y;
    apply();
    handsOffUntil = Date.now() + HANDS_OFF_MS;
  });

  const end = (ev: PointerEvent) => {
    if (!pointers.delete(ev.pointerId)) return;
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      if (dragging) suppressClick = true;
      start = null;
      dragging = false;
      // Se o clique não vier (soltou fora), não deixa o próximo toque ser engolido.
      setTimeout(() => (suppressClick = false), 400);
    }
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);

  // Captura: roda antes dos cliques da sala e engole o clique que fecha um arrasto.
  svg.addEventListener(
    "click",
    (ev) => {
      if (!suppressClick) return;
      suppressClick = false;
      ev.stopImmediatePropagation();
      ev.preventDefault();
    },
    true,
  );

  svg.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const p = toScene(ev.clientX, ev.clientY);
      zoomTo(z * Math.exp(-ev.deltaY * 0.0015), p.x, p.y);
      handsOffUntil = Date.now() + HANDS_OFF_MS;
    },
    { passive: false },
  );

  svg.addEventListener("keydown", (ev) => {
    if (ev.key === "+" || ev.key === "=") zoomTo(z * 1.25, cx, cy);
    else if (ev.key === "-" || ev.key === "_") zoomTo(z / 1.25, cx, cy);
    else if (ev.key === "0") zoomTo(1, cx, cy);
    else return;
    ev.preventDefault();
  });

  if (controls) {
    controls.zoomIn.addEventListener("click", () => zoomTo(z * 1.35, cx, cy));
    controls.zoomOut.addEventListener("click", () => zoomTo(z / 1.35, cx, cy));
    controls.reset.addEventListener("click", () => zoomTo(1, cx, cy));
  }

  // Celular em pé: a sala inteira fica pequena, então começa mais perto (o bicho da pessoa é seguido).
  if (svg.clientWidth > 0 && svg.clientWidth < 560) z = 1.7;
  apply();

  return {
    zoom: () => z,
    follow(x, y) {
      if (z <= 1.001 || Date.now() < handsOffUntil || pointers.size) return;
      // Só mexe se o ponto sai do miolo (60%) da vista; vai aos poucos, sem tranco.
      const mx = view.w * 0.2;
      const my = view.h * 0.2;
      let dx = 0;
      let dy = 0;
      if (x < view.x + mx) dx = x - (view.x + mx);
      else if (x > view.x + view.w - mx) dx = x - (view.x + view.w - mx);
      if (y < view.y + my) dy = y - (view.y + my);
      else if (y > view.y + view.h - my) dy = y - (view.y + view.h - my);
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      cx += dx * 0.12;
      cy += dy * 0.12;
      apply();
    },
  };
}
