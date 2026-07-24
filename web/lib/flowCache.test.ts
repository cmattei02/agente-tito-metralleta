import { afterEach, describe, expect, it } from "vitest";
import { ageMinutes, cacheKey, isFresh, ttlMinutes } from "./flowCache";

const ORIGINAL = process.env.MARKETSNACK_CACHE_MINUTES;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.MARKETSNACK_CACHE_MINUTES;
  else process.env.MARKETSNACK_CACHE_MINUTES = ORIGINAL;
});

describe("ttlMinutes", () => {
  it("por defecto son 60 minutos", () => {
    delete process.env.MARKETSNACK_CACHE_MINUTES;
    expect(ttlMinutes()).toBe(60);
  });

  it("respeta el valor configurado", () => {
    process.env.MARKETSNACK_CACHE_MINUTES = "240";
    expect(ttlMinutes()).toBe(240);
  });

  it("0 es válido: desactiva la caché", () => {
    process.env.MARKETSNACK_CACHE_MINUTES = "0";
    expect(ttlMinutes()).toBe(0);
  });

  it("un valor basura cae al defecto en vez de romper", () => {
    process.env.MARKETSNACK_CACHE_MINUTES = "abc";
    expect(ttlMinutes()).toBe(60);
  });

  it("un negativo también cae al defecto", () => {
    process.env.MARKETSNACK_CACHE_MINUTES = "-5";
    expect(ttlMinutes()).toBe(60);
  });
});

describe("cacheKey", () => {
  it("normaliza el ticker y encadena los parámetros", () => {
    expect(cacheKey(" nvda ", ["5d", 100000, 30, 10])).toBe("NVDA_5d_100000_30_10");
  });

  it("los undefined no colapsan la clave", () => {
    expect(cacheKey("SPY", ["1d", undefined])).toBe("SPY_1d_-");
  });

  it("consultas con distinto premium mínimo NO comparten caché", () => {
    expect(cacheKey("NVDA", ["5d", 100000])).not.toBe(cacheKey("NVDA", ["5d", 500000]));
  });
});

describe("ageMinutes", () => {
  it("calcula los minutos transcurridos", () => {
    const now = Date.parse("2026-07-24T12:00:00Z");
    expect(ageMinutes("2026-07-24T11:30:00Z", now)).toBe(30);
  });

  it("una fecha inválida se trata como infinitamente vieja", () => {
    expect(ageMinutes("no-es-fecha")).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("isFresh", () => {
  const now = Date.parse("2026-07-24T12:00:00Z");

  it("dentro del TTL sigue fresco", () => {
    expect(isFresh("2026-07-24T11:30:00Z", 60, now)).toBe(true);
  });

  it("pasado el TTL ya no", () => {
    expect(isFresh("2026-07-24T10:00:00Z", 60, now)).toBe(false);
  });

  it("justo en el límite se considera caducado", () => {
    expect(isFresh("2026-07-24T11:00:00Z", 60, now)).toBe(false);
  });

  it("TTL 0 desactiva la caché aunque acabe de guardarse", () => {
    expect(isFresh("2026-07-24T11:59:59Z", 0, now)).toBe(false);
  });

  it("un TTL largo mantiene fresco algo de horas atrás", () => {
    expect(isFresh("2026-07-24T08:00:00Z", 480, now)).toBe(true);
  });
});
