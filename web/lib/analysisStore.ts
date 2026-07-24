// Registro histórico de cada análisis completo, por ticker.
//
// Los otros almacenes guardan piezas sueltas (trades, IV, cadena). Éste guarda
// la FOTO COMPLETA de cada búsqueda: el puntaje de los 6 sub-agentes, el precio
// y las métricas clave. Con eso el agente puede:
//   - comparar el mismo ticker en el tiempo (¿el flujo mejora o empeora?)
//   - comparar tickers entre sí (¿cuál tiene mejor score hoy?)
//   - sacar estadísticas (promedio, máximo, tendencia)
//
// Un archivo JSON por ticker en web/data/analysis/. Solo servidor.

import { promises as fs } from "fs";
import path from "path";
import { marketDateStr } from "./occ";

const DATA_DIR = path.join(process.cwd(), "data", "analysis");

/** Tope por ticker: ~1 año de análisis diarios. */
const MAX_PER_TICKER = 400;

/** Puntajes de los 6 sub-agentes (0–10 cada uno). */
export interface SubScores {
  agresividad: number | null;
  conviccion: number | null;
  inusualidad: number | null;
  estructura: number | null;
  contextoIv: number | null;
  confirmacion: number | null;
}

export interface AnalysisSnapshot {
  /** Fecha de mercado (ET) YYYY-MM-DD. Una entrada por día; la última gana. */
  date: string;
  savedAt: string;
  ticker: string;
  /** Puntaje total 0–100 si estaba disponible. */
  total: number | null;
  scores: SubScores;
  /** Precio del subyacente al momento del análisis. */
  price: number | null;
  /** Métricas de apoyo para estadísticas y comparaciones. */
  metrics: {
    notionalTotal?: number | null;
    avgNotionalPerStrike?: number | null;
    callPct?: number | null;
    exceededOi?: number | null;
    unusualCount?: number | null;
    tradesAnalyzed?: number | null;
    lowLiquidity?: boolean | null;
  };
}

export interface AnalysisHistory {
  ticker: string;
  updatedAt: string;
  /** Más reciente primero. */
  snapshots: AnalysisSnapshot[];
}

function fileFor(ticker: string): string {
  return path.join(DATA_DIR, `${ticker.trim().toUpperCase()}.json`);
}

/** Lee el historial de un ticker. Devuelve vacío si aún no hay nada. */
export async function loadAnalysisHistory(ticker: string): Promise<AnalysisHistory> {
  const clean = ticker.trim().toUpperCase();
  try {
    const raw = await fs.readFile(fileFor(clean), "utf8");
    const parsed = JSON.parse(raw) as AnalysisHistory;
    return {
      ticker: clean,
      updatedAt: parsed.updatedAt ?? "",
      snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
    };
  } catch {
    return { ticker: clean, updatedAt: "", snapshots: [] };
  }
}

/**
 * Guarda la foto del análisis. Si ya hay una del mismo día de mercado la
 * reemplaza (la última búsqueda del día es la que vale) en vez de duplicar.
 */
export async function saveAnalysisSnapshot(
  ticker: string,
  snap: Omit<AnalysisSnapshot, "date" | "savedAt" | "ticker">,
): Promise<AnalysisHistory> {
  const clean = ticker.trim().toUpperCase();
  const date = marketDateStr(new Date());
  const entry: AnalysisSnapshot = {
    date,
    savedAt: new Date().toISOString(),
    ticker: clean,
    ...snap,
  };

  const history = await loadAnalysisHistory(clean);
  const rest = history.snapshots.filter((s) => s.date !== date);
  const snapshots = [entry, ...rest]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, MAX_PER_TICKER);

  const next: AnalysisHistory = {
    ticker: clean,
    updatedAt: entry.savedAt,
    snapshots,
  };
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(fileFor(clean), JSON.stringify(next, null, 2), "utf8");
  return next;
}

// ---- Estadísticas ----

export interface ScoreStats {
  n: number;
  last: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
  /** Diferencia entre el último y el anterior (null si no hay dos puntos). */
  delta: number | null;
  /** Dirección de la racha reciente. */
  trend: "sube" | "baja" | "estable" | "sin-datos";
}

/** Estadísticas del puntaje total a lo largo del historial de un ticker. */
export function totalScoreStats(history: AnalysisHistory): ScoreStats {
  const vals = history.snapshots
    .map((s) => s.total)
    .filter((v): v is number => typeof v === "number");
  if (vals.length === 0) {
    return { n: 0, last: null, avg: null, min: null, max: null, delta: null, trend: "sin-datos" };
  }
  const last = vals[0]; // snapshots vienen del más reciente al más antiguo
  const prev = vals.length > 1 ? vals[1] : null;
  const delta = prev == null ? null : Math.round((last - prev) * 100) / 100;
  const trend =
    delta == null ? "sin-datos" : delta > 0.5 ? "sube" : delta < -0.5 ? "baja" : "estable";
  return {
    n: vals.length,
    last,
    avg: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100,
    min: Math.min(...vals),
    max: Math.max(...vals),
    delta,
    trend,
  };
}

/** Promedio histórico de cada sub-agente (ignora los null). */
export function subScoreAverages(history: AnalysisHistory): SubScores {
  const keys: (keyof SubScores)[] = [
    "agresividad",
    "conviccion",
    "inusualidad",
    "estructura",
    "contextoIv",
    "confirmacion",
  ];
  const out = {} as SubScores;
  for (const k of keys) {
    const vals = history.snapshots
      .map((s) => s.scores?.[k])
      .filter((v): v is number => typeof v === "number");
    out[k] = vals.length
      ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
      : null;
  }
  return out;
}

/** Lista los tickers que ya tienen historial guardado. */
export async function listTrackedTickers(): Promise<string[]> {
  try {
    const files = await fs.readdir(DATA_DIR);
    return files
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""))
      .sort();
  } catch {
    return [];
  }
}

export interface TickerComparison {
  ticker: string;
  date: string;
  total: number | null;
  price: number | null;
  scores: SubScores;
  /** Cuántos análisis hay guardados de este ticker. */
  n: number;
}

/**
 * Última foto de cada ticker seguido, ordenada por puntaje total —
 * la tabla comparativa "¿cuál está mejor hoy?".
 */
export async function compareTickers(): Promise<TickerComparison[]> {
  const tickers = await listTrackedTickers();
  const rows: TickerComparison[] = [];
  for (const t of tickers) {
    const h = await loadAnalysisHistory(t);
    const latest = h.snapshots[0];
    if (!latest) continue;
    rows.push({
      ticker: t,
      date: latest.date,
      total: latest.total,
      price: latest.price,
      scores: latest.scores,
      n: h.snapshots.length,
    });
  }
  return rows.sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
}
