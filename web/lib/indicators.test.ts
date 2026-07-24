import { describe, expect, it } from "vitest";
import {
  buildIndicators,
  clip,
  ema,
  sma,
  trendReading,
  vwapSeries,
  type IndBar,
} from "./indicators";

/** Serie con cierres dados; time = índice (segundos), OHLC coherente. */
function bars(closes: number[], vwaps?: number[]): IndBar[] {
  return closes.map((c, i) => ({
    time: i,
    open: c,
    high: c + 1,
    low: c - 1,
    close: c,
    volume: 100,
    vwap: vwaps?.[i],
  }));
}

const ramp = (n: number, start = 1) =>
  Array.from({ length: n }, (_, i) => start + i);

describe("sma", () => {
  it("arranca en la barra nº period y promedia correctamente", () => {
    const out = sma(bars([1, 2, 3, 4, 5]), 3);
    expect(out).toEqual([
      { time: 2, value: 2 }, // (1+2+3)/3
      { time: 3, value: 3 }, // (2+3+4)/3
      { time: 4, value: 4 }, // (3+4+5)/3
    ]);
  });

  it("devuelve vacío si no hay barras suficientes", () => {
    expect(sma(bars([1, 2]), 5)).toEqual([]);
  });

  it("sobre una serie constante devuelve ese mismo valor", () => {
    const out = sma(bars([7, 7, 7, 7]), 2);
    expect(out.every((p) => p.value === 7)).toBe(true);
  });

  it("period <= 0 devuelve vacío", () => {
    expect(sma(bars([1, 2, 3]), 0)).toEqual([]);
  });
});

describe("ema", () => {
  it("se siembra con la SMA del primer bloque", () => {
    const out = ema(bars([1, 2, 3, 4]), 3);
    // semilla = (1+2+3)/3 = 2 en la barra 2
    expect(out[0]).toEqual({ time: 2, value: 2 });
    // siguiente = 4*0.5 + 2*0.5 = 3   (k = 2/(3+1) = 0.5)
    expect(out[1].time).toBe(3);
    expect(out[1].value).toBeCloseTo(3, 10);
  });

  it("sobre una serie constante se mantiene en ese valor", () => {
    const out = ema(bars([5, 5, 5, 5, 5, 5]), 3);
    expect(out.every((p) => Math.abs(p.value - 5) < 1e-12)).toBe(true);
  });

  it("en una rampa lineal converge al mismo valor que la SMA", () => {
    // Propiedad matemática: con pendiente constante ambas retrasan (p-1)/2·d,
    // así que coinciden. La EMA no "va por delante" en una recta.
    const serie = bars(ramp(60));
    const e = ema(serie, 20);
    const s = sma(serie, 20);
    expect(e[e.length - 1].value).toBeCloseTo(s[s.length - 1].value, 6);
  });

  it("reacciona más rápido que la SMA ante un salto de precio", () => {
    // Plano en 100 y luego salto a 200: ahí sí se ve la ventaja de la EMA.
    const serie = bars([...Array(40).fill(100), ...Array(5).fill(200)]);
    const e = ema(serie, 20);
    const s = sma(serie, 20);
    expect(e[e.length - 1].value).toBeGreaterThan(s[s.length - 1].value);
  });

  it("devuelve vacío si hay menos barras que el period", () => {
    expect(ema(bars([1, 2, 3]), 10)).toEqual([]);
  });
});

describe("vwapSeries", () => {
  it("usa el vwap del proveedor cuando existe", () => {
    const out = vwapSeries(bars([10, 20], [11, 21]));
    expect(out.map((p) => p.value)).toEqual([11, 21]);
  });

  it("cae al precio típico (H+L+C)/3 si no hay vwap", () => {
    const out = vwapSeries(bars([10]));
    // high 11, low 9, close 10 → (11+9+10)/3 = 10
    expect(out[0].value).toBeCloseTo(10, 10);
  });

  it("ignora un vwap no positivo", () => {
    const out = vwapSeries(bars([10], [0]));
    expect(out[0].value).toBeCloseTo(10, 10);
  });
});

describe("clip", () => {
  it("deja solo los puntos desde `from` en adelante", () => {
    const pts = [
      { time: 1, value: 1 },
      { time: 5, value: 5 },
      { time: 9, value: 9 },
    ];
    expect(clip(pts, 5).map((p) => p.time)).toEqual([5, 9]);
  });
});

describe("buildIndicators", () => {
  it("preset daytrading devuelve VWAP + EMA 15/20/50", () => {
    const out = buildIndicators(bars(ramp(80)), "daytrading");
    expect(out.map((s) => s.key)).toEqual(["vwap", "ema15", "ema20", "ema50"]);
  });

  it("preset tendencia devuelve SMA 50/100/200", () => {
    const out = buildIndicators(bars(ramp(250)), "tendencia");
    expect(out.map((s) => s.key)).toEqual(["sma50", "sma100", "sma200"]);
    expect(out.every((s) => s.points.length > 0)).toBe(true);
  });

  it("el warmup permite que SMA200 tenga valor desde el primer punto visible", () => {
    // 250 barras de historia, ventana visible = últimas 30
    const serie = bars(ramp(250));
    const visibleFrom = serie[serie.length - 30].time;
    const [, , sma200] = buildIndicators(serie, "tendencia", visibleFrom);
    expect(sma200.points.length).toBe(30);
    expect(sma200.points[0].time).toBe(visibleFrom);
  });

  it("sin suficiente historia, SMA200 queda vacía en vez de romper", () => {
    const [, , sma200] = buildIndicators(bars(ramp(50)), "tendencia");
    expect(sma200.points).toEqual([]);
  });
});

describe("trendReading", () => {
  it("marca alcista fuerte cuando precio > SMA50 > SMA100 > SMA200", () => {
    const out = trendReading(bars(ramp(250)), 1000);
    expect(out?.direction).toBe("alcista");
    expect(out?.strength).toBe("fuerte");
  });

  it("marca bajista fuerte en una serie descendente con precio abajo", () => {
    const out = trendReading(bars(ramp(250, 1).reverse()), 0.5);
    expect(out?.direction).toBe("bajista");
    expect(out?.strength).toBe("fuerte");
  });

  it("devuelve null sin historia suficiente", () => {
    expect(trendReading(bars(ramp(50)), 10)).toBeNull();
  });

  it("devuelve null si no hay precio", () => {
    expect(trendReading(bars(ramp(250)), 0)).toBeNull();
  });
});
