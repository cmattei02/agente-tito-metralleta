// Historial de análisis por ticker — memoria del agente para comparar y sacar estadísticas.
//
//   GET  /api/analysis?ticker=XXX  → historial + estadísticas de ese ticker
//   GET  /api/analysis?compare=1   → última foto de TODOS los tickers, rankeada
//   POST /api/analysis             → guarda la foto del análisis recién hecho

import {
  compareTickers,
  loadAnalysisHistory,
  saveAnalysisSnapshot,
  subScoreAverages,
  totalScoreStats,
  type SubScores,
} from "@/lib/analysisStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  if (searchParams.get("compare") != null) {
    try {
      return Response.json({ rows: await compareTickers() });
    } catch {
      return Response.json({ error: "No se pudo leer el historial." }, { status: 500 });
    }
  }

  const ticker = (searchParams.get("ticker") ?? "").trim().toUpperCase();
  if (!ticker) return Response.json({ error: "ticker requerido" }, { status: 400 });

  try {
    const history = await loadAnalysisHistory(ticker);
    return Response.json({
      ticker,
      snapshots: history.snapshots,
      stats: totalScoreStats(history),
      subAverages: subScoreAverages(history),
    });
  } catch {
    return Response.json({ error: "No se pudo leer el historial." }, { status: 500 });
  }
}

/** Números que llegan como null/undefined se normalizan a null. */
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }

  const ticker = String(body.ticker ?? "").trim().toUpperCase();
  if (!ticker) return Response.json({ error: "ticker requerido" }, { status: 400 });

  const s = (body.scores ?? {}) as Record<string, unknown>;
  const scores: SubScores = {
    agresividad: num(s.agresividad),
    conviccion: num(s.conviccion),
    inusualidad: num(s.inusualidad),
    estructura: num(s.estructura),
    contextoIv: num(s.contextoIv),
    confirmacion: num(s.confirmacion),
  };
  const m = (body.metrics ?? {}) as Record<string, unknown>;

  try {
    const saved = await saveAnalysisSnapshot(ticker, {
      total: num(body.total),
      price: num(body.price),
      scores,
      metrics: {
        notionalTotal: num(m.notionalTotal),
        avgNotionalPerStrike: num(m.avgNotionalPerStrike),
        callPct: num(m.callPct),
        exceededOi: num(m.exceededOi),
        unusualCount: num(m.unusualCount),
        tradesAnalyzed: num(m.tradesAnalyzed),
        lowLiquidity: typeof m.lowLiquidity === "boolean" ? m.lowLiquidity : null,
      },
    });
    return Response.json({ ok: true, ticker, saved: saved.snapshots.length });
  } catch {
    return Response.json({ error: "No se pudo guardar el análisis." }, { status: 500 });
  }
}
