// Caché en disco del flujo de MarketSnack.
//
// POR QUÉ EXISTE: MarketSnack admite UNA sola sesión por cuenta. Cada vez que la
// app consulta, el servidor rota la cookie y la copia del navegador del usuario
// queda inválida — o sea, la app lo expulsa de MarketSnack. Con el auto-refresco
// eso pasaba decenas de veces por análisis.
//
// Con caché, la app reutiliza lo ya descargado y solo vuelve a MarketSnack
// cuando el dato caduca (TTL). Menos llamadas = menos expulsiones.
//
// TTL configurable con MARKETSNACK_CACHE_MINUTES (por defecto 60).
// Solo servidor.

import { promises as fs } from "fs";
import path from "path";
import type { RawTrade } from "./flow";

const DIR = path.join(process.cwd(), "data", "flowcache");

/** Minutos que se considera fresco lo guardado. */
export function ttlMinutes(): number {
  const raw = Number(process.env.MARKETSNACK_CACHE_MINUTES);
  return Number.isFinite(raw) && raw >= 0 ? raw : 60;
}

export interface CachedFlow {
  ticker: string;
  key: string;
  savedAt: string;
  trades: RawTrade[];
  pages: number;
  truncated: boolean;
}

/** Distingue consultas con distintos parámetros (ventana, premium mínimo…). */
export function cacheKey(ticker: string, parts: (string | number | undefined)[]): string {
  return [ticker.trim().toUpperCase(), ...parts.map((p) => p ?? "-")].join("_");
}

/** Minutos transcurridos desde que se guardó. */
export function ageMinutes(savedAt: string, now = Date.now()): number {
  const t = Date.parse(savedAt);
  if (!Number.isFinite(t)) return Number.POSITIVE_INFINITY;
  return (now - t) / 60000;
}

/** true si lo guardado sigue sirviendo. TTL 0 desactiva la caché. */
export function isFresh(savedAt: string, ttl = ttlMinutes(), now = Date.now()): boolean {
  if (ttl <= 0) return false;
  return ageMinutes(savedAt, now) < ttl;
}

function fileFor(key: string): string {
  // El key puede traer caracteres raros del filtro; se normaliza para el disco.
  return path.join(DIR, `${key.replace(/[^A-Za-z0-9_.-]/g, "_")}.json`);
}

/** Devuelve lo cacheado si sigue fresco; null si no hay o ya caducó. */
export async function readFlowCache(key: string): Promise<CachedFlow | null> {
  try {
    const raw = await fs.readFile(fileFor(key), "utf8");
    const rec = JSON.parse(raw) as CachedFlow;
    if (!rec?.savedAt || !Array.isArray(rec.trades)) return null;
    return isFresh(rec.savedAt) ? rec : null;
  } catch {
    return null;
  }
}

/** Guarda el resultado. Nunca lanza: fallar aquí no debe romper la consulta. */
export async function writeFlowCache(
  key: string,
  ticker: string,
  data: { trades: RawTrade[]; pages: number; truncated: boolean },
): Promise<void> {
  try {
    const rec: CachedFlow = {
      ticker: ticker.trim().toUpperCase(),
      key,
      savedAt: new Date().toISOString(),
      ...data,
    };
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(fileFor(key), JSON.stringify(rec), "utf8");
  } catch {
    // Sin disco: se sigue sirviendo en vivo.
  }
}
