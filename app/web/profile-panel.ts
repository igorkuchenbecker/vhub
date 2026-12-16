// Painel "Meu perfil": edição ao vivo do bicho (nome, espécie, cor e acessório) com prévia,
// persistência no navegador (localStorage) e sincronização com a sala.
import { ACCESSORIES, COLORS, SPECIES, type Profile, type ServerMessage } from "../shared/protocol.ts";
import { cleanProfile, MAX_NAME, validateProfile } from "../shared/validate.ts";
import type { RoomConnection } from "./connection.ts";
import { store } from "./store.ts";
import { deleteAccount, recoveryLink } from "./account.ts";
import { ACCESSORY_PT, avatarSvg, COLOR_PT, miniSvg, REJECT_PT, SPECIES_PT } from "./ui.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export interface ProfilePanel {
  open(): void;
  onMessage(msg: ServerMessage): boolean;
  onConnection(ok: boolean): void;
}

/** Perfil a partir do membro, com os cosméticos equipados (ADR 0012). */
export function toProfile(m: Profile): Profile {
  return { name: m.name, color: m.color, species: m.species, accessory: m.accessory, ...(m.equipped ? { equipped: { ...m.equipped } } : {}) };
}

function sameProfile(a: Profile, b: Profile): boolean {
  return a.name === b.name && a.color === b.color && a.species === b.species && a.accessory === b.accessory && JSON.stringify(a.equipped ?? {}) === JSON.stringify(b.equipped ?? {});
}

export function mountProfilePanel(conn: RoomConnection): ProfilePanel {
  const dialog = $<HTMLDialogElement>("profile-modal");
  const form = $<HTMLFormElement>("profile-form");
  const nameInput = $<HTMLInputElement>("p-name");
  const nameCount = $("p-name-count");
  const speciesBox = $("p-species");
  const colorsBox = $("p-colors");
  const accBox = $("p-acc");
  const statusEl = $("p-status");
  const saveBtn = $<HTMLButtonElement>("p-save");
  const previewChar = $("profile-preview-char");
  const previewName = $("profile-preview-name");
  const previewAvatar = $("profile-preview-avatar");
  const openBtn = $<HTMLButtonElement>("my-profile-btn");
  const topAvatar = $("my-profile-avatar");

  let draft: Profile = cleanProfile(store.profile());
  let pendingActionId: string | null = null;
  let pendingProfile: Profile | null = null;

  const speciesBtns = new Map<Profile["species"], HTMLButtonElement>();
  const colorBtns = new Map<string, HTMLButtonElement>();
  const accBtns = new Map<Profile["accessory"], HTMLButtonElement>();

  function setStatus(text: string, isError = false): void {
    statusEl.textContent = text;
    statusEl.className = isError ? "profile-status bad" : "profile-status";
  }

  function renderTopbarButton(p: Profile): void {
    topAvatar.replaceChildren(avatarSvg(p.species, p.color, p.accessory, 28));
    openBtn.title = `Editar meu perfil (${p.name})`;
    openBtn.setAttribute("aria-label", `Meu perfil: ${p.name}. Clique para editar.`);
  }

  function renderPreview(): void {
    previewChar.replaceChildren(miniSvg(draft.species, draft.color, draft.accessory, 96, draft.equipped));
    const displayName = draft.name.replace(/\s+/g, " ").trim();
    previewName.textContent = displayName || "…";
    previewAvatar.replaceChildren(avatarSvg(draft.species, draft.color, draft.accessory, 48));
    nameCount.textContent = `${displayName.length}/${MAX_NAME}`;
  }

  function initControls(): void {
    speciesBox.replaceChildren(
      ...SPECIES.map((s) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("aria-label", SPECIES_PT[s]);
        b.onclick = () => {
          draft.species = s;
          renderControls();
          renderPreview();
        };
        speciesBtns.set(s, b);
        return b;
      }),
    );

    colorsBox.replaceChildren(
      ...COLORS.map((c) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch";
        b.style.background = c;
        b.setAttribute("aria-label", `Cor ${COLOR_PT[c]}`);
        b.onclick = () => {
          draft.color = c;
          renderControls();
          renderPreview();
        };
        colorBtns.set(c, b);
        return b;
      }),
    );

    accBox.replaceChildren(
      ...ACCESSORIES.map((a) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = ACCESSORY_PT[a];
        b.onclick = () => {
          draft.accessory = a;
          renderControls();
          renderPreview();
        };
        accBtns.set(a, b);
        return b;
      }),
    );
  }

  function renderControls(): void {
    for (const [s, b] of speciesBtns) {
      b.setAttribute("aria-pressed", String(s === draft.species));
      const svg = miniSvg(s, draft.color, draft.accessory, 56);
      if (s === draft.species) svg.classList.add("walking");
      b.replaceChildren(svg);
    }
    for (const [c, b] of colorBtns) {
      b.setAttribute("aria-pressed", String(c === draft.color));
    }
    for (const [a, b] of accBtns) {
      b.setAttribute("aria-pressed", String(a === draft.accessory));
    }
  }

  function currentProfile(): Profile {
    const me = conn.me();
    if (me) {
      return toProfile(me);
    }
    return cleanProfile(store.profile());
  }

  // Perfil salvo no servidor (ADR 0011): link de recuperação e apagar, com confirmação em dois cliques.
  const accountBox = $<HTMLDetailsElement>("p-account");
  const accountStatus = $("p-account-status");
  const deleteBtn = $<HTMLButtonElement>("p-delete");
  let confirmDelete = false;
  function renderAccount(): void {
    accountBox.hidden = !store.account();
    confirmDelete = false;
    deleteBtn.textContent = "Apagar perfil salvo";
    accountStatus.textContent = "";
  }
  $("p-copy-link").onclick = () => {
    const key = store.account();
    if (!key) return;
    navigator.clipboard.writeText(recoveryLink(key)).then(
      () => (accountStatus.textContent = "Link copiado. Guarde em lugar seguro."),
      () => (accountStatus.textContent = `Não deu para copiar. O link é: ${recoveryLink(key)}`),
    );
  };
  deleteBtn.onclick = () => {
    if (!confirmDelete) {
      confirmDelete = true;
      deleteBtn.textContent = "Confirmar: apagar de vez";
      accountStatus.textContent = "O servidor esquece este perfil. Nesta sala você continua como está.";
      return;
    }
    void deleteAccount().then((ok) => {
      if (ok) renderAccount();
      accountStatus.textContent = ok ? "Perfil apagado do servidor." : "Não deu para apagar agora. Tente de novo.";
    });
  };

  function open(): void {
    renderAccount();
    draft = currentProfile();
    nameInput.value = draft.name;
    pendingActionId = null;
    pendingProfile = null;
    saveBtn.disabled = false;
    setStatus("");
    renderControls();
    renderPreview();
    if (!dialog.open) dialog.showModal();
    nameInput.focus();
  }

  function close(): void {
    pendingActionId = null;
    pendingProfile = null;
    saveBtn.disabled = false;
    setStatus("");
    if (dialog.open) dialog.close();
  }

  initControls();
  renderTopbarButton(cleanProfile(store.profile()));

  openBtn.onclick = open;
  $("p-cancel").onclick = close;
  $("profile-close").onclick = close;
  dialog.addEventListener("cancel", (ev) => {
    ev.preventDefault();
    close();
  });
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) close();
  });

  nameInput.addEventListener("input", () => {
    draft.name = nameInput.value;
    setStatus("");
    renderPreview();
  });

  form.onsubmit = (ev) => {
    ev.preventDefault();
    if (pendingActionId) return;
    const valid = validateProfile(draft);
    if (!valid) {
      setStatus("Escolha um nome de 1 a 24 caracteres.", true);
      nameInput.focus();
      return;
    }
    const me = conn.me();
    if (me && sameProfile(me, valid)) {
      store.setProfile(valid);
      close();
      return;
    }
    if (!conn.connected) {
      setStatus("Sem conexão com a sala. Tente novamente em instantes.", true);
      return;
    }
    saveBtn.disabled = true;
    setStatus("Salvando…");
    pendingProfile = valid;
    pendingActionId = conn.act({ type: "update-profile", profile: valid });
  };

  function onMessage(msg: ServerMessage): boolean {
    switch (msg.type) {
      case "welcome": {
        const me = conn.me();
        if (me) {
          const p = toProfile(me);
          renderTopbarButton(p);
          store.setProfile(p);
        }
        return false;
      }
      case "member": {
        if (msg.member.id !== conn.memberId) return false;
        const saved: Profile = toProfile(msg.member);
        store.setProfile(saved);
        renderTopbarButton(saved);
        if (pendingActionId !== null && (!pendingProfile || sameProfile(saved, pendingProfile))) {
          pendingActionId = null;
          pendingProfile = null;
          saveBtn.disabled = false;
          if (dialog.open) dialog.close();
        }
        return false;
      }
      case "rejected": {
        if (!pendingActionId || msg.actionId !== pendingActionId) return false;
        pendingActionId = null;
        pendingProfile = null;
        saveBtn.disabled = false;
        if (msg.reason === "rate-limited") {
          setStatus("Calma! Você mudou o perfil muitas vezes seguidas; espere alguns segundos.", true);
        } else if (msg.reason === "invalid") {
          setStatus("Não deu para salvar: confira o nome (até 24 caracteres) e as opções.", true);
        } else {
          setStatus(REJECT_PT[msg.reason] || "Não foi possível salvar o perfil agora.", true);
        }
        return true;
      }
      default:
        return false;
    }
  }

  function onConnection(ok: boolean): void {
    if (!ok && pendingActionId) {
      pendingActionId = null;
      pendingProfile = null;
      saveBtn.disabled = false;
      if (dialog.open) setStatus("Conexão perdida. Tente salvar novamente ao reconectar.", true);
    }
  }

  return { open, onMessage, onConnection };
}
