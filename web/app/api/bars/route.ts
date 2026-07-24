// GET /api/bars?ticker=XXX&tf=...  — barras del subyacente para las gráficas.
//
// `tf` combina periodo visible + tamaño de vela. Además del set original
// (1y, 15m10d, 5m5d) se aceptan las combinaciones periodo×intervalo del panel
// técnico: 90d|30d|1w × 1d|1h|30m|15m|5m.
//
// Cada tf descarga historia EXTRA ("warmup") antes de la ventana visible para
// que SMA(200)/EMA(50) tengan valor desde el primer punto que se ve; la
// respuesta incluye `visibleFrom` (unix s) para recortar en el cliente.

import { fetchBars, MassiveError } from "@/lib/massive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TfCfg {
  m: number;
  span: "day" | "minute" | "hour";
  /** Días naturales de la ventana visible. */
  days: number;
  /** Días naturales extra descargados antes, solo para calentar indicadores. */
  warmup: number;
}

/** ~200 barras de warmup, estimadas por barras/día natural de cada intervalo. */
const TF: Record<string, TfCfg> = {
  // set original (compatibilidad con la gráfica de flujo)
  "1y": { m: 1, span: "day", days: 365, warmup: 0 },
  "15m10d": { m: 15, span: "minute", days: 10, warmup: 5 },
  "5m5d": { m: 5, span: "minute", days: 5, warmup: 2 },

  // periodo 90 días
  "90d-1d": { m: 1, span: "day", days: 90, warmup: 420 },
  "90d-1h": { m: 1, span: "hour", days: 90, warmup: 30 },
  "90d-30m": { m: 30, span: "minute", days: 90, warmup: 15 },
  "90d-15m": { m: 15, span: "minute", days: 90, warmup: 8 },
  "90d-5m": { m: 5, span: "minute", days: 90, warmup: 4 },

  // periodo 30 días
  "30d-1d": { m: 1, span: "day", days: 30, warmup: 420 },
  "30d-1h": { m: 1, span: "hour", days: 30, warmup: 30 },
  "30d-30m": { m: 30, span: "minute", days: 30, warmup: 15 },
  "30d-15m": { m: 15, span: "minute", days: 30, warmup: 8 },
  "30d-5m": { m: 5, span: "minute", days: 30, warmup: 4 },

  // periodo 1 semana
  "1w-1d": { m: 1, span: "day", days: 7, warmup: 420 },
  "1w-1h": { m: 1, span: "hour", days: 7, warmup: 30 },
  "1w-30m": { m: 30, span: "minute", days: 7, warmup: 15 },
  "1w-15m": { m: 15, span: "minute", days: 7, warmup: 8 },
  "1w-5m": { m: 5, span: "minute", days: 7, warmup: 4 },
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const ticker = (searchParams.get("ticker") ?? "").trim().toUpperCase();
  const tf = searchParams.get("tf") ?? "5m5d";
  const cfg = TF[tf] ?? TF["5m5d"];
  if (!ticker) return Response.json({ error: "ticker requerido" }, { status: 400 });
  try {
    // Massive no expone "hour" como span propio: 1 hora = 60 minutos.
    const span: "day" | "minute" = cfg.span === "day" ? "day" : "minute";
    const mult = cfg.span === "hour" ? cfg.m * 60 : cfg.m;
    const bars = await fetchBars(ticker, mult, span, cfg.days + cfg.warmup);
    const visibleFrom = Math.floor((Date.now() - cfg.days * 86_400_000) / 1000);
    return Response.json({ ticker, tf, visibleFrom, bars });
  } catch (err) {
    const message = err instanceof MassiveError ? err.message : "Error al cargar barras.";
    return Response.json({ error: message }, { status: 502 });
  }
}
