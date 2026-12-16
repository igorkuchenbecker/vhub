// O que o navegador guarda: o último perfil, a chave do perfil que dura (ADR 0011), a chave de
// anfitrião, a chave de dono e a chave de retorno de cada sala.
// Nada disso sai do navegador, exceto quando enviado ao próprio servidor do vhub.
import type { Profile } from "../shared/protocol.ts";

const get = <T>(key: string): T | null => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const set = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // modo privado ou armazenamento cheio: segue sem guardar
  }
};

export interface AccountKey {
  id: string;
  secret: string;
}

export const store = {
  account: (): AccountKey | null => {
    const a = get<AccountKey>("vhub.account");
    return a && typeof a.id === "string" && typeof a.secret === "string" ? a : null;
  },
  setAccount: (a: AccountKey) => set("vhub.account", a),
  clearAccount: () => {
    try {
      localStorage.removeItem("vhub.account");
    } catch {
      /* ignora */
    }
  },
  profile: (): Partial<Profile> | null => get<Partial<Profile>>("vhub.profile"),
  setProfile: (p: Profile) => set("vhub.profile", p),
  ownerKey: (roomId: string): string | undefined => get<string>(`vhub.owner.${roomId}`) ?? undefined,
  setOwnerKey: (roomId: string, key: string) => set(`vhub.owner.${roomId}`, key),
  hostKey: (): string | undefined => get<string>("vhub.hostKey") ?? undefined,
  setHostKey: (key: string) => set("vhub.hostKey", key),
  // A chave de retorno fica só nesta aba (sessionStorage): duas abas são duas pessoas.
  resume: (roomId: string): { memberId: string; key: string } | undefined => {
    try {
      const v = sessionStorage.getItem(`vhub.resume.${roomId}`);
      return v ? (JSON.parse(v) as { memberId: string; key: string }) : undefined;
    } catch {
      return undefined;
    }
  },
  setResume: (roomId: string, r: { memberId: string; key: string }) => {
    try {
      sessionStorage.setItem(`vhub.resume.${roomId}`, JSON.stringify(r));
    } catch {
      /* ignora */
    }
  },
  clearResume: (roomId: string) => {
    try {
      sessionStorage.removeItem(`vhub.resume.${roomId}`);
    } catch {
      /* ignora */
    }
  },
};
