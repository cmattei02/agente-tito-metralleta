import { describe, expect, it } from "vitest";
import {
  MAGNIFICENT_7,
  averagePositive,
  evaluateLiquidity,
  referenceFromSamples,
} from "./liquidity";

describe("MAGNIFICENT_7", () => {
  it("son los siete nombres de referencia", () => {
    expect(MAGNIFICENT_7).toHaveLength(7);
    expect(MAGNIFICENT_7).toContain("NVDA");
    expect(MAGNIFICENT_7).toContain("AAPL");
  });
});

describe("averagePositive", () => {
  it("promedia solo los valores positivos", () => {
    expect(averagePositive([10, 20, 0, -5])).toBe(15);
  });

  it("devuelve 0 si no hay ninguno positivo", () => {
    expect(averagePositive([0, -1])).toBe(0);
    expect(averagePositive([])).toBe(0);
  });
});

describe("referenceFromSamples", () => {
  it("promedia como mucho la ventana pedida (5 días)", () => {
    // 6 muestras: solo deben contar las 5 primeras (más recientes)
    const ref = referenceFromSamples([10, 20, 30, 40, 50, 1000]);
    expect(ref).toBe(30);
  });

  it("tolera menos muestras que la ventana", () => {
    expect(referenceFromSamples([10, 20])).toBe(15);
  });
});

describe("evaluateLiquidity", () => {
  it("sin referencia no evalúa y no marca como no fiable", () => {
    const r = evaluateLiquidity(100_000_000, 0);
    expect(r.status).toBe("sin-referencia");
    expect(r.pct).toBeNull();
    expect(r.unreliable).toBe(false);
  });

  it("sin nocional de cadena tampoco evalúa", () => {
    expect(evaluateLiquidity(0, 100).status).toBe("sin-referencia");
  });

  it("marca ALERTA por debajo del 60% del promedio", () => {
    const r = evaluateLiquidity(50, 100, 5); // 50%
    expect(r.status).toBe("alerta");
    expect(r.unreliable).toBe(true);
    expect(r.pct).toBeCloseTo(50);
    expect(r.message).toContain("no ser fiables");
  });

  it("marca PRECAUCIÓN en la banda de disparidad 20–40%", () => {
    const r = evaluateLiquidity(70, 100, 5); // 70% ⇒ 30% de disparidad
    expect(r.status).toBe("precaucion");
    expect(r.unreliable).toBe(true);
    expect(r.disparity).toBeCloseTo(30);
  });

  it("el límite del 80% sigue siendo precaución (disparidad 20%)", () => {
    expect(evaluateLiquidity(80, 100).status).toBe("precaucion");
  });

  it("justo por encima del 80% ya es normal", () => {
    const r = evaluateLiquidity(80.5, 100);
    expect(r.status).toBe("ok");
    expect(r.unreliable).toBe(false);
  });

  it("el límite del 60% cae en precaución, no en alerta", () => {
    expect(evaluateLiquidity(60, 100).status).toBe("precaucion");
  });

  it("una cadena más líquida que los líderes es normal", () => {
    const r = evaluateLiquidity(300, 100, 5);
    expect(r.status).toBe("ok");
    expect(r.pct).toBeCloseTo(300);
    expect(r.disparity).toBeCloseTo(-200); // está por encima
  });

  it("conserva los insumos y los días de histórico", () => {
    const r = evaluateLiquidity(90, 100, 3);
    expect(r.chainAvg).toBe(90);
    expect(r.reference).toBe(100);
    expect(r.days).toBe(3);
  });
});
