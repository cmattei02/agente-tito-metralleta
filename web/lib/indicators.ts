// Indicadores de tendencia para la gráfica del subyacente.
//
// Dos presets, según cómo se esté mirando el gráfico:
//   - Day Trading: VWAP + EMA(15) + EMA(20) + EMA(50)
//   - Tendencia:   SMA(50) + SMA(100) + SMA(200)
//
// Las series se calculan sobre TODA la historia recibida (incluido el warmup
// previo a la ventana visible) y después se recortan: si no, una SMA(200)
// arrancaría vacía en los primeros 200 puntos de la vista.

export interface IndBar {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  vwap?: number;
}

export interface IndPoint {
  time: number;
  value: number;
}

export type IndicatorPreset = "daytrading" | "tendencia";

export interface IndicatorSeries {
  /** Etiqueta visible, p. ej. "EMA 20". */
  label: string;
  /** Clave estable para colores/tests. */
  key: string;
  points: IndPoint[];
}

/** Media móvil simple. Devuelve un punto por cada barra desde la nº `period`. */
export function sma(bars: IndBar[], period: number): IndPoint[] {
  if (period <= 0) return [];
  const out: IndPoint[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) out.push({ time: bars[i].time, value: sum / period });
  }
  return out;
}

/**
 * Media móvil exponencial. Se siembra con la SMA de las primeras `period`
 * barras (convención estándar) en vez del primer cierre: sembrar con un solo
 * precio deja la EMA sesgada durante decenas de barras.
 */
export function ema(bars: IndBar[], period: number): IndPoint[] {
  if (period <= 0 || bars.length < period) return [];
  const k = 2 / (period + 1);
  const out: IndPoint[] = [];
  let seed = 0;
  for (let i = 0; i < period; i++) seed += bars[i].close;
  let prev = seed / period;
  out.push({ time: bars[period - 1].time, value: prev });
  for (let i = period; i < bars.length; i++) {
    prev = bars[i].close * k + prev * (1 - k);
    out.push({ time: bars[i].time, value: prev });
  }
  return out;
}

/**
 * VWAP por barra, tal como lo entrega Massive (`vw`). No es un VWAP anclado:
 * es el precio medio ponderado por volumen *de esa barra*. Si el proveedor no
 * lo manda, se aproxima con el precio típico (H+L+C)/3.
 */
export function vwapSeries(bars: IndBar[]): IndPoint[] {
  return bars.map((b) => ({
    time: b.time,
    value:
      typeof b.vwap === "number" && b.vwap > 0
        ? b.vwap
        : (b.high + b.low + b.close) / 3,
  }));
}

/** Recorta una serie a las barras cuyo tiempo sea >= `from`. */
export function clip(points: IndPoint[], from: number): IndPoint[] {
  return points.filter((p) => p.time >= from);
}

/**
 * Construye las series del preset pedido.
 * `visibleFrom` (unix seconds) recorta el resultado a la ventana visible,
 * conservando el warmup solo para el cálculo.
 */
export function buildIndicators(
  bars: IndBar[],
  preset: IndicatorPreset,
  visibleFrom?: number,
): IndicatorSeries[] {
  const cut = (p: IndPoint[]) => (visibleFrom == null ? p : clip(p, visibleFrom));
  if (preset === "tendencia") {
    return [
      { key: "sma50", label: "SMA 50", points: cut(sma(bars, 50)) },
      { key: "sma100", label: "SMA 100", points: cut(sma(bars, 100)) },
      { key: "sma200", label: "SMA 200", points: cut(sma(bars, 200)) },
    ];
  }
  return [
    { key: "vwap", label: "VWAP", points: cut(vwapSeries(bars)) },
    { key: "ema15", label: "EMA 15", points: cut(ema(bars, 15)) },
    { key: "ema20", label: "EMA 20", points: cut(ema(bars, 20)) },
    { key: "ema50", label: "EMA 50", points: cut(ema(bars, 50)) },
  ];
}

/** Lectura de tendencia: precio vs SMA 50/100/200 (para el scorecard/resumen). */
export function trendReading(
  bars: IndBar[],
  price: number,
): { direction: "alcista" | "bajista"; strength: "fuerte" | "normal"; sma50: number; sma100: number; sma200: number } | null {
  const s50 = sma(bars, 50);
  const s100 = sma(bars, 100);
  const s200 = sma(bars, 200);
  if (!s50.length || !s100.length || !s200.length || !price) return null;
  const v50 = s50[s50.length - 1].value;
  const v100 = s100[s100.length - 1].value;
  const v200 = s200[s200.length - 1].value;
  let up = 0;
  if (price > v50) up++;
  if (v50 > v100) up++;
  if (v100 > v200) up++;
  return {
    direction: up >= 2 ? "alcista" : "bajista",
    strength: up === 3 || up === 0 ? "fuerte" : "normal",
    sma50: v50,
    sma100: v100,
    sma200: v200,
  };
}
