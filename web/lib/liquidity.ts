// Tarea 6 del Agente Principal — fiabilidad de la cadena por liquidez.
//
// Compara el nocional promedio por strike de la cadena consultada contra el
// promedio de las "7 Magníficas" (los nombres más líquidos del mercado). Si la
// cadena queda muy por debajo, los datos de esa cadena son poco fiables y hay
// que avisarlo antes de que el scorecard saque conclusiones.
//
// Umbrales del documento:
//   - liquidez < 60% del promedio de los líderes  → alerta
//   - disparidad 20%–40% respecto a los líderes   → alerta (precaución)
//     (equivale a estar entre el 60% y el 80% del promedio)
//
// Este módulo es puro: recibe los promedios ya calculados. Quien llame se
// encarga de traer las cadenas y de persistir la referencia de 5 días.

/** Los nombres más líquidos: referencia de "cadena sana". */
export const MAGNIFICENT_7 = [
  "AAPL",
  "MSFT",
  "NVDA",
  "AMZN",
  "GOOGL",
  "META",
  "TSLA",
] as const;

export type LiquidityStatus = "ok" | "precaucion" | "alerta" | "sin-referencia";

export interface LiquidityCheck {
  status: LiquidityStatus;
  /** Porcentaje de la cadena respecto al promedio de los líderes. */
  pct: number | null;
  /** Cuánto por debajo de los líderes está, en puntos porcentuales. */
  disparity: number | null;
  /** Nocional promedio por strike de la cadena consultada. */
  chainAvg: number;
  /** Referencia (promedio de 5 días de las 7 Magníficas). */
  reference: number;
  /** Días de histórico que respaldan la referencia. */
  days: number;
  message: string;
  /** true cuando el panel debe marcar los datos como poco fiables. */
  unreliable: boolean;
}

/** Promedio simple, ignorando valores no positivos. */
export function averagePositive(values: number[]): number {
  const ok = values.filter((v) => typeof v === "number" && v > 0);
  if (!ok.length) return 0;
  return ok.reduce((a, b) => a + b, 0) / ok.length;
}

/**
 * Evalúa la cadena contra la referencia de las 7 Magníficas.
 * `days` es cuántas fotos diarias respaldan la referencia (el documento pide 5).
 */
export function evaluateLiquidity(
  chainAvg: number,
  reference: number,
  days = 0,
): LiquidityCheck {
  const base = {
    chainAvg: chainAvg > 0 ? chainAvg : 0,
    reference: reference > 0 ? reference : 0,
    days,
  };
  if (!(reference > 0) || !(chainAvg > 0)) {
    return {
      ...base,
      status: "sin-referencia",
      pct: null,
      disparity: null,
      unreliable: false,
      message:
        "Sin referencia de liquidez de las 7 Magníficas todavía; no se puede evaluar la fiabilidad de la cadena.",
    };
  }

  const pct = (chainAvg / reference) * 100;
  const disparity = 100 - pct;

  if (pct < 60) {
    return {
      ...base,
      status: "alerta",
      pct,
      disparity,
      unreliable: true,
      message: `Liquidez al ${pct.toFixed(0)}% del promedio de las 7 Magníficas (por debajo del 60%): los datos de esta cadena podrían no ser fiables.`,
    };
  }
  if (pct <= 80) {
    return {
      ...base,
      status: "precaucion",
      pct,
      disparity,
      unreliable: true,
      message: `Disparidad de liquidez del ${disparity.toFixed(0)}% frente a los líderes (rango 20–40%): tomar la cadena con precaución.`,
    };
  }
  return {
    ...base,
    status: "ok",
    pct,
    disparity,
    unreliable: false,
    message: `Liquidez al ${pct.toFixed(0)}% del promedio de las 7 Magníficas: cadena en rango normal.`,
  };
}

/**
 * Referencia de 5 días: promedio de las fotos diarias guardadas.
 * Recibe las muestras más recientes primero; usa como mucho `window`.
 */
export function referenceFromSamples(samples: number[], window = 5): number {
  return averagePositive(samples.slice(0, window));
}
