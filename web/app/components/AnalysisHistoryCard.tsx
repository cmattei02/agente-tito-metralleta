"use client";

import { useEffect, useState } from "react";

interface SubScores {
  agresividad: number | null;
  conviccion: number | null;
  inusualidad: number | null;
  estructura: number | null;
  contextoIv: number | null;
  confirmacion: number | null;
}

interface Snapshot {
  date: string;
  total: number | null;
  price: number | null;
  scores: SubScores;
}

interface Stats {
  n: number;
  last: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
  delta: number | null;
  trend: "sube" | "baja" | "estable" | "sin-datos";
}

interface CompareRow {
  ticker: string;
  date: string;
  total: number | null;
  price: number | null;
  n: number;
}

const SUBS: { key: keyof SubScores; label: string }[] = [
  { key: "agresividad", label: "Agr" },
  { key: "conviccion", label: "Conv" },
  { key: "inusualidad", label: "Inus" },
  { key: "estructura", label: "Estr" },
  { key: "contextoIv", label: "IV" },
  { key: "confirmacion", label: "Conf" },
];

const TREND: Record<Stats["trend"], string> = {
  sube: "▲ sube",
  baja: "▼ baja",
  estable: "= estable",
  "sin-datos": "—",
};

/**
 * Memoria del agente: el historial de análisis de este ticker y la comparativa
 * contra el resto de tickers ya analizados. Se refresca cuando `refreshKey`
 * cambia (es decir, cuando la página acaba de guardar un análisis nuevo).
 */
export default function AnalysisHistoryCard({
  ticker,
  refreshKey,
}: {
  ticker: string;
  refreshKey: number;
}) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [compare, setCompare] = useState<CompareRow[]>([]);
  const [tab, setTab] = useState<"hist" | "comp">("hist");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/analysis?ticker=${encodeURIComponent(ticker)}`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelled || j.error) return;
        setSnapshots(j.snapshots ?? []);
        setStats(j.stats ?? null);
      })
      .catch(() => {});
    fetch("/api/analysis?compare=1")
      .then((r) => r.json())
      .then((j) => !cancelled && !j.error && setCompare(j.rows ?? []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ticker, refreshKey]);

  if (!stats || stats.n === 0) {
    return (
      <div className="card">
        <div className="card-title">Historial del agente</div>
        <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
          Este es el primer análisis guardado de {ticker}. A partir de la próxima
          búsqueda podrás comparar cómo evoluciona.
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-title">Historial del agente · {ticker}</div>

      <div className="hist-stats">
        <div className="hist-stat">
          <div className="hist-k">Último</div>
          <div className="hist-v">{stats.last ?? "—"}</div>
        </div>
        <div className="hist-stat">
          <div className="hist-k">Promedio</div>
          <div className="hist-v">{stats.avg ?? "—"}</div>
        </div>
        <div className="hist-stat">
          <div className="hist-k">Mín · Máx</div>
          <div className="hist-v">{stats.min ?? "—"} · {stats.max ?? "—"}</div>
        </div>
        <div className="hist-stat">
          <div className="hist-k">Tendencia</div>
          <div className={`hist-v ${stats.trend === "sube" ? "up" : stats.trend === "baja" ? "down" : ""}`}>
            {TREND[stats.trend]}
            {stats.delta != null && stats.delta !== 0 && (
              <span className="hist-delta"> {stats.delta > 0 ? "+" : ""}{stats.delta}</span>
            )}
          </div>
        </div>
        <div className="hist-stat">
          <div className="hist-k">Análisis</div>
          <div className="hist-v">{stats.n}</div>
        </div>
      </div>

      <div className="tf-toggle" style={{ margin: "12px 0 10px" }}>
        <button type="button" className={`tf-btn ${tab === "hist" ? "on" : ""}`} onClick={() => setTab("hist")}>
          Evolución de {ticker}
        </button>
        <button type="button" className={`tf-btn ${tab === "comp" ? "on" : ""}`} onClick={() => setTab("comp")}>
          Comparar tickers ({compare.length})
        </button>
      </div>

      {tab === "hist" ? (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Total</th>
                <th>Precio</th>
                {SUBS.map((s) => <th key={s.key}>{s.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {snapshots.slice(0, 20).map((s) => (
                <tr key={s.date}>
                  <td>{s.date}</td>
                  <td><b>{s.total ?? "—"}</b></td>
                  <td>{s.price != null ? `$${s.price.toFixed(2)}` : "—"}</td>
                  {SUBS.map((k) => <td key={k.key}>{s.scores?.[k.key] ?? "—"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Ticker</th>
                <th>Total</th>
                <th>Precio</th>
                <th>Último análisis</th>
                <th>Historial</th>
              </tr>
            </thead>
            <tbody>
              {compare.map((r) => (
                <tr key={r.ticker} className={r.ticker === ticker ? "unusual" : ""}>
                  <td><b>{r.ticker}</b></td>
                  <td><b>{r.total ?? "—"}</b></td>
                  <td>{r.price != null ? `$${r.price.toFixed(2)}` : "—"}</td>
                  <td>{r.date}</td>
                  <td>{r.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 11.5, marginTop: 8 }}>
        Se guarda una foto por día de mercado y por ticker; la última búsqueda del día
        reemplaza a la anterior. El total solo se calcula cuando las 6 categorías están puntuadas.
      </p>
    </div>
  );
}
