"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildIndicators, type IndBar, type IndicatorPreset } from "@/lib/indicators";
import type { TfBar } from "@/lib/types";

/** Colores por indicador (estables entre renders y presets). */
const IND_COLOR: Record<string, string> = {
  vwap: "#b98cff",
  ema15: "#4da3ff",
  ema20: "#ffb020",
  ema50: "#3fd07a",
  sma50: "#3fd07a",
  sma100: "#ffb020",
  sma200: "#4da3ff",
};

const PERIODS = [
  { key: "90d", label: "90 días" },
  { key: "30d", label: "30 días" },
  { key: "1w", label: "1 semana" },
] as const;

const INTERVALS = [
  { key: "1d", label: "1 día" },
  { key: "1h", label: "1 hora" },
  { key: "30m", label: "30 min" },
  { key: "15m", label: "15 min" },
  { key: "5m", label: "5 min" },
] as const;

type PeriodKey = (typeof PERIODS)[number]["key"];
type IntervalKey = (typeof INTERVALS)[number]["key"];

const num = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function isDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.theme === "dark";
}

/**
 * Gráfica técnica del subyacente con dos lecturas:
 *   - Day Trading: VWAP + EMA 15/20/50
 *   - Tendencia:   SMA 50/100/200
 * Los indicadores se calculan con el warmup que manda /api/bars y luego se
 * recortan a la ventana visible (`visibleFrom`).
 */
export default function TechnicalChart({
  ticker,
  price,
}: {
  ticker: string;
  price?: number | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [period, setPeriod] = useState<PeriodKey>("90d");
  const [interval, setIntervalKey] = useState<IntervalKey>("1d");
  const [preset, setPreset] = useState<IndicatorPreset>("daytrading");
  const [candles, setCandles] = useState(true);
  const [bars, setBars] = useState<TfBar[] | null>(null);
  const [visibleFrom, setVisibleFrom] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Para redibujar cuando cambia el tema (los colores del chart no son CSS).
  const [dark, setDark] = useState(false);

  const tf = `${period}-${interval}`;

  useEffect(() => {
    setDark(isDark());
    const obs = new MutationObserver(() => setDark(isDark()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!ticker) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/bars?ticker=${encodeURIComponent(ticker)}&tf=${tf}`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j.error) {
          setError(j.error);
          setBars(null);
        } else {
          setBars(j.bars ?? []);
          setVisibleFrom(typeof j.visibleFrom === "number" ? j.visibleFrom : null);
        }
      })
      .catch(() => !cancelled && setError("No se pudieron cargar las barras."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [ticker, tf]);

  /** Barras visibles (el resto es warmup, solo alimenta los indicadores). */
  const view = useMemo(() => {
    if (!bars) return [];
    if (visibleFrom == null) return bars;
    return bars.filter((b) => b.time >= visibleFrom);
  }, [bars, visibleFrom]);

  const series = useMemo(() => {
    if (!bars || bars.length === 0) return [];
    return buildIndicators(bars as IndBar[], preset, visibleFrom ?? undefined);
  }, [bars, preset, visibleFrom]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || view.length === 0) return;

    let disposed = false;
    let cleanup = () => {};

    (async () => {
      const { createChart, ColorType, CrosshairMode, LineStyle } = await import(
        "lightweight-charts"
      );
      if (disposed || !containerRef.current) return;

      const grid = dark ? "#26304250" : "#26304230";
      const chart = createChart(containerRef.current, {
        layout: {
          background: { type: ColorType.Solid, color: "transparent" },
          textColor: dark ? "#9aa7b4" : "#8a93a6",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
        },
        grid: { vertLines: { color: grid }, horzLines: { color: grid } },
        crosshair: { mode: CrosshairMode.Normal },
        rightPriceScale: { borderColor: "#26304260", scaleMargins: { top: 0.08, bottom: 0.26 } },
        timeScale: {
          borderColor: "#26304260",
          timeVisible: interval !== "1d",
          secondsVisible: false,
        },
        height: 420,
        width: containerRef.current.clientWidth,
      });

      // Precio: velas o línea de cierre.
      let priceSeries;
      if (candles) {
        priceSeries = chart.addCandlestickSeries({
          upColor: "#3fd07a",
          downColor: "#ff6b6b",
          borderVisible: false,
          wickUpColor: "#3fd07a",
          wickDownColor: "#ff6b6b",
        });
        priceSeries.setData(
          view.map((b) => ({
            time: b.time as never,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
          })),
        );
      } else {
        priceSeries = chart.addLineSeries({
          color: dark ? "#e6edf3" : "#101828",
          lineWidth: 2,
        });
        priceSeries.setData(view.map((b) => ({ time: b.time as never, value: b.close })));
      }

      // Precio actual como línea de referencia.
      if (price) {
        priceSeries.createPriceLine({
          price,
          color: dark ? "#e6edf3" : "#101828",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: "Actual",
        });
      }

      // Volumen en escala propia, abajo.
      const vol = chart.addHistogramSeries({
        priceFormat: { type: "volume" },
        priceScaleId: "vol",
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vol.setData(
        view.map((b) => ({
          time: b.time as never,
          value: b.volume ?? 0,
          color: b.close >= b.open ? "rgba(63,208,122,.45)" : "rgba(255,107,107,.45)",
        })),
      );

      // Indicadores del preset.
      for (const s of series) {
        if (s.points.length === 0) continue;
        const line = chart.addLineSeries({
          color: IND_COLOR[s.key] ?? "#8a93a6",
          lineWidth: 2,
          lastValueVisible: false,
          priceLineVisible: false,
        });
        line.setData(s.points.map((p) => ({ time: p.time as never, value: p.value })));
      }

      chart.timeScale().fitContent();

      const onResize = () => {
        if (containerRef.current) chart.applyOptions({ width: containerRef.current.clientWidth });
      };
      window.addEventListener("resize", onResize);
      cleanup = () => {
        window.removeEventListener("resize", onResize);
        chart.remove();
      };
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [view, series, candles, price, dark, interval]);

  return (
    <div className="card">
      <div className="card-title">Gráfica técnica · {ticker}</div>

      <div className="tech-controls">
        <div className="tf-toggle">
          <button type="button" className={`tf-btn ${preset === "daytrading" ? "on" : ""}`} onClick={() => setPreset("daytrading")}>Day Trading</button>
          <button type="button" className={`tf-btn ${preset === "tendencia" ? "on" : ""}`} onClick={() => setPreset("tendencia")}>Tendencia</button>
        </div>
        <div className="tf-toggle">
          <button type="button" className={`tf-btn ${candles ? "on" : ""}`} onClick={() => setCandles(true)}>Velas</button>
          <button type="button" className={`tf-btn ${!candles ? "on" : ""}`} onClick={() => setCandles(false)}>Líneas</button>
        </div>
        <div className="tf-toggle">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" className={`tf-btn ${period === p.key ? "on" : ""}`} onClick={() => setPeriod(p.key)}>{p.label}</button>
          ))}
        </div>
        <div className="tf-toggle">
          {INTERVALS.map((i) => (
            <button key={i.key} type="button" className={`tf-btn ${interval === i.key ? "on" : ""}`} onClick={() => setIntervalKey(i.key)}>{i.label}</button>
          ))}
        </div>
      </div>

      <div className="tech-legend">
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: IND_COLOR[s.key] ?? "#8a93a6" }} />
            {s.label}
            {s.points.length > 0 && <b> {num.format(s.points[s.points.length - 1].value)}</b>}
            {s.points.length === 0 && <em> sin historia suficiente</em>}
          </span>
        ))}
        <span><i style={{ background: "rgba(63,208,122,.45)" }} />Volumen</span>
      </div>

      {loading && <div className="chart-loading">Cargando {interval} · {period}…</div>}
      {error && <div className="chart-loading">{error}</div>}
      {!loading && !error && view.length === 0 && (
        <div className="chart-loading">Sin barras para este periodo.</div>
      )}
      <div ref={containerRef} style={{ width: "100%" }} />
    </div>
  );
}
