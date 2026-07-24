import { describe, expect, it } from "vitest";
import {
  cookieChanged,
  mergeCookies,
  parseCookieHeader,
  parseSetCookie,
} from "./cookieStore";

describe("parseSetCookie", () => {
  it("extrae nombre y valor ignorando los atributos", () => {
    const out = parseSetCookie([
      "_market_snack_session=abc123; path=/; HttpOnly; SameSite=Lax",
    ]);
    expect(out).toEqual([{ name: "_market_snack_session", value: "abc123" }]);
  });

  it("procesa varias cabeceras Set-Cookie", () => {
    const out = parseSetCookie([
      "_market_snack_session=s1; path=/",
      "remember_user_token=r1; path=/; expires=Fri, 07 Aug 2026 17:39:45 GMT",
    ]);
    expect(out.map((c) => c.name)).toEqual([
      "_market_snack_session",
      "remember_user_token",
    ]);
  });

  it("descarta cookies de analítica (no son de sesión)", () => {
    const out = parseSetCookie([
      "_ga=GA1.1.123; path=/",
      "_clck=xyz; path=/",
      "AMP_51e64=abc; path=/",
      "intercom-session-x=zzz; path=/",
      "_market_snack_session=real; path=/",
    ]);
    expect(out).toEqual([{ name: "_market_snack_session", value: "real" }]);
  });

  it("tolera cabeceras vacías o malformadas", () => {
    expect(parseSetCookie(["", "sinigual", "=novalue"])).toEqual([]);
  });

  it("conserva valores que contienen '=' (base64)", () => {
    const out = parseSetCookie(["_market_snack_session=YWJjZGVm==; path=/"]);
    expect(out[0].value).toBe("YWJjZGVm==");
  });
});

describe("parseCookieHeader", () => {
  it("convierte la cabecera en mapa", () => {
    const m = parseCookieHeader("a=1; b=2;  c=3 ");
    expect(m.get("a")).toBe("1");
    expect(m.get("c")).toBe("3");
    expect(m.size).toBe(3);
  });

  it("devuelve mapa vacío si la cadena está vacía", () => {
    expect(parseCookieHeader("").size).toBe(0);
  });
});

describe("mergeCookies", () => {
  it("sobrescribe la cookie rotada y conserva las demás", () => {
    const merged = mergeCookies("remember_user_token=viejo; _market_snack_session=s1", [
      { name: "_market_snack_session", value: "s2" },
    ]);
    expect(merged).toBe("remember_user_token=viejo; _market_snack_session=s2");
  });

  it("añade cookies nuevas al final", () => {
    const merged = mergeCookies("a=1", [{ name: "b", value: "2" }]);
    expect(merged).toBe("a=1; b=2");
  });

  it("un valor vacío NO borra la cookie: conserva la credencial de respaldo", () => {
    // MarketSnack limpia remember_user_token al desplazar la sesión; si lo
    // borráramos, habría que volver a copiar la cookie a mano.
    const merged = mergeCookies("remember_user_token=r1; _market_snack_session=s1", [
      { name: "remember_user_token", value: "" },
    ]);
    expect(merged).toBe("remember_user_token=r1; _market_snack_session=s1");
  });

  it("sin actualizaciones devuelve la cookie intacta", () => {
    expect(mergeCookies("a=1; b=2", [])).toBe("a=1; b=2");
  });

  it("refresca ambas cookies de sesión a la vez", () => {
    const merged = mergeCookies(
      "remember_user_token=r1; _market_snack_session=s1; otra=x",
      [
        { name: "remember_user_token", value: "r2" },
        { name: "_market_snack_session", value: "s2" },
      ],
    );
    expect(merged).toBe("remember_user_token=r2; _market_snack_session=s2; otra=x");
  });
});

describe("cookieChanged", () => {
  it("es false cuando el servidor manda el mismo valor", () => {
    expect(cookieChanged("a=1", [{ name: "a", value: "1" }])).toBe(false);
  });

  it("es false si no hay actualizaciones", () => {
    expect(cookieChanged("a=1", [])).toBe(false);
  });

  it("es true cuando cambia un valor", () => {
    expect(cookieChanged("a=1", [{ name: "a", value: "2" }])).toBe(true);
  });

  it("es true cuando llega una cookie nueva", () => {
    expect(cookieChanged("a=1", [{ name: "b", value: "2" }])).toBe(true);
  });
});
