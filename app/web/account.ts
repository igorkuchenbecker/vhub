// Perfil que dura (ADR 0011): id e segredo do servidor do vhub, guardados neste navegador.
// O link de recuperação (…/#perfil=ID.SEGREDO) leva o perfil para outro aparelho; o "#" faz o
// segredo não ir para o servidor em pedidos de página nem para logs.
import type { Profile } from "../shared/protocol.ts";
import { store, type AccountKey } from "./store.ts";

const HASH = "#perfil=";

async function post<T>(path: string, body: unknown): Promise<{ ok: boolean; data: T | null }> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, data: res.ok ? ((await res.json()) as T) : null };
  } catch {
    return { ok: false, data: null };
  }
}

/** Link para abrir este perfil em outro aparelho. */
export function recoveryLink(key: AccountKey): string {
  return `${location.origin}/${HASH}${key.id}.${key.secret}`;
}

/**
 * Chamado ao abrir o vhub: aplica um link de recuperação, se veio um, ou cria um perfil novo
 * (anônimo) quando o servidor tem perfis ligados. Falhas não impedem de usar a sala.
 * Devolve uma frase para mostrar, se houver algo a dizer.
 */
export async function setupAccount(): Promise<string | null> {
  if (location.hash.startsWith(HASH)) {
    const [id, secret] = location.hash.slice(HASH.length).split(".");
    history.replaceState(null, "", location.pathname + location.search); // o segredo sai da barra
    const loaded = await post<{ profile: Profile | null; xp: number }>("/api/profile/load", { id, secret });
    if (!loaded.ok || !id || !secret) return "Esse link de recuperação não abriu nenhum perfil neste servidor.";
    store.setAccount({ id, secret });
    if (loaded.data?.profile) store.setProfile(loaded.data.profile);
    return "Perfil recuperado neste aparelho.";
  }
  if (store.account()) return null;
  const created = await post<AccountKey>("/api/profile", {});
  if (created.ok && created.data) store.setAccount(created.data);
  return null;
}

/** Apaga o perfil no servidor e esquece a chave neste navegador. */
export async function deleteAccount(): Promise<boolean> {
  const key = store.account();
  if (!key) return true;
  const r = await post<{ ok: boolean }>("/api/profile/delete", key);
  if (r.ok) store.clearAccount();
  return r.ok;
}
