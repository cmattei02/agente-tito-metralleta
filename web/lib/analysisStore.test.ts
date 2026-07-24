import { describe, expect, it } from "vitest";
import {
  subScoreAverages,
  totalScoreStats,
  type AnalysisHistory,
  type AnalysisSnapshot,
  type SubScores,
} from "./analysisStore";

const EMPTY_SCORES: SubScores = {
  agresividad: null,
  conviccion: null,
  inusualidad: null,
  estructura: null,
  contextoIv: null,
  confirmacion: null,
};

function snap(date: string, total: number | null, scores: Partial<SubScores> = {}): AnalysisSnapshot {
  return {
    date,
    savedAt: `${date}T20:00:00.000Z`,
    ticker: "NVDA",
    total,
    scores: { ...EMPTY_SCORES, ...scores },
    price: 200,
    metrics: {},
  };
}

/** El almacén guarda del más reciente al más antiguo. */
function history(snapshots: AnalysisSnapshot[]): AnalysisHistory {
  return { ticker: "NVDA", updatedAt: "", snapshots };
}

describe("totalScoreStats", () => {
  it("sin datos devuelve todo en null", () => {
    const s = totalScoreStats(history([]));
    expect(s).toEqual({
      n: 0, last: null, avg: null, min: null, max: null, delta: null, trend: "sin-datos",
    });
  });

  it("calcula último, promedio, mínimo y máximo", () => {
    const s = totalScoreStats(history([snap("2026-07-24", 80), snap("2026-07-23", 60), snap("2026-07-22", 40)]));
    expect(s.n).toBe(3);
    expect(s.last).toBe(80); // el más reciente va primero
    expect(s.avg).toBe(60);
    expect(s.min).toBe(40);
    expect(s.max).toBe(80);
  });

  it("marca tendencia al alza comparando con el análisis anterior", () => {
    const s = totalScoreStats(history([snap("2026-07-24", 75), snap("2026-07-23", 60)]));
    expect(s.delta).toBe(15);
    expect(s.trend).toBe("sube");
  });

  it("marca tendencia a la baja", () => {
    const s = totalScoreStats(history([snap("2026-07-24", 50), snap("2026-07-23", 70)]));
    expect(s.delta).toBe(-20);
    expect(s.trend).toBe("baja");
  });

  it("un cambio mínimo se considera estable, no ruido de tendencia", () => {
    const s = totalScoreStats(history([snap("2026-07-24", 70.2), snap("2026-07-23", 70)]));
    expect(s.trend).toBe("estable");
  });

  it("con una sola foto no hay delta ni tendencia", () => {
    const s = totalScoreStats(history([snap("2026-07-24", 70)]));
    expect(s.n).toBe(1);
    expect(s.last).toBe(70);
    expect(s.delta).toBeNull();
    expect(s.trend).toBe("sin-datos");
  });

  it("ignora las fotos sin puntaje total", () => {
    const s = totalScoreStats(history([snap("2026-07-24", null), snap("2026-07-23", 60)]));
    expect(s.n).toBe(1);
    expect(s.last).toBe(60);
  });
});

describe("subScoreAverages", () => {
  it("promedia cada sub-agente por separado", () => {
    const h = history([
      snap("2026-07-24", 80, { agresividad: 8, conviccion: 6 }),
      snap("2026-07-23", 60, { agresividad: 4, conviccion: 6 }),
    ]);
    const avg = subScoreAverages(h);
    expect(avg.agresividad).toBe(6); // (8+4)/2
    expect(avg.conviccion).toBe(6);
  });

  it("un sub-agente sin datos queda en null, no en 0", () => {
    const avg = subScoreAverages(history([snap("2026-07-24", 80, { agresividad: 8 })]));
    expect(avg.agresividad).toBe(8);
    expect(avg.inusualidad).toBeNull(); // never medido ≠ midió 0
  });

  it("ignora los null al promediar", () => {
    const h = history([
      snap("2026-07-24", 80, { estructura: 10 }),
      snap("2026-07-23", 60), // estructura null
    ]);
    expect(subScoreAverages(h).estructura).toBe(10);
  });

  it("sin historial todos quedan en null", () => {
    expect(subScoreAverages(history([]))).toEqual(EMPTY_SCORES);
  });
});
