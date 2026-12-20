// Gestos do bicho (ADR 0016): acenar é um gesto rápido; dançar e sentar ficam até a pessoa andar ou levantar.
import type { Gesture, Pose } from "../shared/protocol.ts";
import type { RoomConnection } from "./connection.ts";

const GESTURE_UI: { gesture: Exclude<Gesture, "stand">; emoji: string; label: string }[] = [
  { gesture: "wave", emoji: "👋", label: "Acenar" },
  { gesture: "dance", emoji: "🕺", label: "Dançar" },
  { gesture: "sit", emoji: "🪑", label: "Sentar" },
];

/** Botões de gesto. Dançar e sentar ligam e desligam (aria-pressed segue a pose atual). */
export function mountGestures(conn: RoomConnection, box: HTMLElement): { refresh(): void } {
  const buttons = new Map<Pose, HTMLButtonElement>();
  box.replaceChildren(
    ...GESTURE_UI.map(({ gesture, emoji, label }) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = emoji;
      b.title = label;
      b.setAttribute("aria-label", label);
      if (gesture !== "wave") {
        b.setAttribute("aria-pressed", "false");
        buttons.set(gesture, b);
      }
      b.onclick = () => {
        const on = gesture !== "wave" && conn.me()?.pose === gesture;
        conn.act({ type: "gesture", gesture: on ? "stand" : gesture });
      };
      return b;
    }),
  );
  return {
    refresh() {
      const pose = conn.me()?.pose;
      for (const [p, b] of buttons) b.setAttribute("aria-pressed", String(pose === p));
    },
  };
}
