// Cookie viva de MarketSnack, con auto-refresco.
//
// El problema: MarketSnack rota la cookie de sesión en cada respuesta
// (`Set-Cookie`) y solo admite UNA sesión a la vez. Si ignoramos esa rotación,
// nos quedamos con un valor viejo que el servidor acaba rechazando y hay que
// volver a copiarla del navegador a mano.
//
// La solución: cada respuesta que traiga `Set-Cookie` actualiza el valor
// guardado en disco. Mientras la app siga consultando, la sesión se mantiene
// viva sola.
//
// Precedencia: data/marketsnack-cookie.json (viva) → MARKETSNACK_COOKIE (.env.local).
// Solo servidor.

import { promises as fs } from "fs";
import path from "path";

const FILE = path.join(process.cwd(), "data", "marketsnack-cookie.json");

/** Cookies que NO son de sesión: analítica y tracking. No hace falta guardarlas. */
const NOISE = /^(_ga|_gid|_gcl_au|_clck|_clsk|_fbp|_twpid|AMP_|amplitude_|intercom-)/i;

export interface CookieRecord {
  cookie: string;
  updatedAt: string;
  /** Cuántas veces se ha refrescado sola desde que se pegó a mano. */
  refreshes: number;
}

// ---- Funciones puras (testables sin tocar disco ni red) ----

/**
 * Parsea cabeceras `Set-Cookie` y devuelve los pares nombre/valor.
 * Ignora los atributos (Path, Expires, HttpOnly…) y el ruido de analítica.
 */
export function parseSetCookie(headers: string[]): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  for (const h of headers) {
    if (!h) continue;
    // "nombre=valor; Path=/; HttpOnly" → solo interesa el primer segmento
    const first = h.split(";")[0]?.trim();
    if (!first) continue;
    const eq = first.indexOf("=");
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (!name || NOISE.test(name)) continue;
    out.push({ name, value });
  }
  return out;
}

/** Convierte una cabecera Cookie en mapa nombre→valor, conservando el orden. */
export function parseCookieHeader(cookie: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of (cookie ?? "").split(";")) {
    const p = part.trim();
    if (!p) continue;
    const eq = p.indexOf("=");
    if (eq <= 0) continue;
    map.set(p.slice(0, eq).trim(), p.slice(eq + 1).trim());
  }
  return map;
}

/**
 * Fusiona las cookies nuevas sobre las actuales.
 * Las que ya existían se sobrescriben; las nuevas se añaden al final; el resto
 * se conserva tal cual. Devuelve la cabecera Cookie lista para enviar.
 */
export function mergeCookies(
  current: string,
  updates: { name: string; value: string }[],
): string {
  const map = parseCookieHeader(current);
  for (const u of updates) {
    // Un valor vacío es el servidor pidiendo borrar la cookie. NO la borramos:
    // MarketSnack limpia `remember_user_token` cuando otra sesión desplaza a la
    // nuestra, y perderlo nos deja sin credencial de respaldo para reintentar.
    // Conservar un valor muerto es inofensivo; perderlo obliga a copiarla a mano.
    if (u.value === "" || u.value === '""') continue;
    map.set(u.name, u.value);
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

/** true si la fusión cambia algo (evita escribir en disco sin motivo). */
export function cookieChanged(
  current: string,
  updates: { name: string; value: string }[],
): boolean {
  if (updates.length === 0) return false;
  return mergeCookies(current, updates) !== current;
}

// ---- Persistencia ----

/** Cookie a usar: la viva del disco si existe, si no la de .env.local. */
export async function getLiveCookie(): Promise<string> {
  try {
    const raw = await fs.readFile(FILE, "utf8");
    const rec = JSON.parse(raw) as CookieRecord;
    if (rec.cookie && rec.cookie.trim()) return rec.cookie.trim();
  } catch {
    // Sin archivo todavía: se arranca con la del entorno.
  }
  return (process.env.MARKETSNACK_COOKIE ?? "").trim();
}

/** Guarda la cookie refrescada. Nunca lanza: fallar aquí no debe romper la petición. */
export async function saveLiveCookie(cookie: string): Promise<void> {
  try {
    let refreshes = 0;
    try {
      const prev = JSON.parse(await fs.readFile(FILE, "utf8")) as CookieRecord;
      refreshes = (prev.refreshes ?? 0) + 1;
    } catch {
      refreshes = 1;
    }
    const rec: CookieRecord = {
      cookie,
      updatedAt: new Date().toISOString(),
      refreshes,
    };
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(rec, null, 2), "utf8");
  } catch {
    // Disco lleno o sin permisos: seguimos con la cookie en memoria.
  }
}

/**
 * Aplica el `Set-Cookie` de una respuesta a la cookie guardada.
 * Devuelve la cabecera Cookie actualizada (o la actual si no cambió nada).
 */
export async function absorbSetCookie(
  current: string,
  response: Response,
): Promise<string> {
  // getSetCookie() devuelve todas las cabeceras Set-Cookie por separado;
  // el get() clásico las junta en una sola y rompe valores con comas.
  const headers =
    typeof (response.headers as unknown as { getSetCookie?: () => string[] })
      .getSetCookie === "function"
      ? (response.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
      : [response.headers.get("set-cookie") ?? ""].filter(Boolean);

  const updates = parseSetCookie(headers);
  if (!cookieChanged(current, updates)) return current;
  const merged = mergeCookies(current, updates);
  await saveLiveCookie(merged);
  return merged;
}
