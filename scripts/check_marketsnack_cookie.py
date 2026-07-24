#!/usr/bin/env python3
"""Vigilante de la cookie de MarketSnack.

Comprueba dos cosas distintas, porque pueden fallar por separado:

  1. CADUCIDAD  — el `remember_user_token` lleva dentro su propia fecha `exp`
     puesta por el servidor. Se decodifica sin llamar a nadie.
  2. VALIDEZ    — la sesión puede morir antes de esa fecha (logout, cambio de
     contraseña, invalidación del lado del servidor). Solo se sabe probando.

Salida: texto legible + código de salida
  0 = todo bien · 1 = avisar (caduca pronto) · 2 = ya no sirve
"""

import base64
import datetime
import json
import os
import re
import sys
import urllib.error
import urllib.request

ENV_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", ".env.local"
)
BASE = "https://app.marketsnack.com"
# Aviso cuando queden estos días o menos.
WARN_DAYS = 4


def read_cookie():
    """Saca MARKETSNACK_COOKIE de .env.local."""
    if not os.path.exists(ENV_PATH):
        return None, "No existe web/.env.local"
    with open(ENV_PATH, "r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line.startswith("MARKETSNACK_COOKIE="):
                val = line.split("=", 1)[1].strip()
                return (val or None), (None if val else "MARKETSNACK_COOKIE está vacía")
    return None, "No se encontró MARKETSNACK_COOKIE en .env.local"


def token_expiry(cookie):
    """Decodifica la fecha `exp` del remember_user_token (base64 → JSON)."""
    m = re.search(r"remember_user_token=([^;]+)", cookie or "")
    if not m:
        return None
    raw = urllib.parse.unquote(m.group(1)) if hasattr(urllib, "parse") else m.group(1)
    payload = raw.split("--")[0]
    try:
        payload += "=" * (-len(payload) % 4)  # rellenar padding base64
        data = json.loads(base64.b64decode(payload).decode("utf-8", "ignore"))
        exp = data.get("_rails", {}).get("exp")
        if not exp:
            return None
        return datetime.datetime.fromisoformat(exp.replace("Z", "+00:00"))
    except Exception:
        return None


def session_alive(cookie):
    """Prueba real contra el mismo endpoint que usa la app (/api/flow_feed).

    Devuelve (viva, motivo, sesion_desplazada). `sesion_desplazada` marca el
    caso especial de MarketSnack: solo admite UNA sesión a la vez, así que
    entrar desde otro navegador mata la cookie guardada aunque no haya caducado.
    """
    # Misma forma de consulta que usa la app: sin `filter[scope]=all` el
    # servidor responde 422 aunque la sesión sea válida.
    url = (
        BASE + "/api/flow_feed?filter%5Bscope%5D=all"
        "&filter%5Bsymbol%5D%5B%5D=SPY&filter%5Bpremium%5D%5Bgte%5D=5000000"
    )
    req = urllib.request.Request(
        url,
        headers={
            "Cookie": cookie,
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            body = resp.read(400).decode("utf-8", "ignore")
            if resp.status == 200 and "<!DOCTYPE" not in body:
                return True, "sesión válida", False
            return False, "el servidor devolvió la página de login", False
    except urllib.error.HTTPError as e:
        body = ""
        try:
            body = e.read(400).decode("utf-8", "ignore")
        except Exception:  # noqa
            pass
        if "another browser" in body or "otro navegador" in body:
            return False, "la sesión se abrió en otro navegador", True
        if e.code in (401, 403):
            return False, "sesión rechazada (%d)" % e.code, False
        return False, "error HTTP %d" % e.code, False
    except Exception as e:  # noqa
        return False, "error de red: %s" % e, False


def main():
    import urllib.parse  # noqa: F401  (lo usa token_expiry)

    cookie, err = read_cookie()
    if not cookie:
        print("❌ MarketSnack: %s" % err)
        print("   Arregla: pega la cookie en web/.env.local (MARKETSNACK_COOKIE=...)")
        return 2

    alive, detail, displaced = session_alive(cookie)
    exp = token_expiry(cookie)
    now = datetime.datetime.now(datetime.timezone.utc)

    if not alive:
        print("❌ MarketSnack: la cookie YA NO SIRVE (%s)." % detail)
        if displaced:
            print("   MarketSnack solo permite UNA sesión a la vez: al entrar desde")
            print("   otro navegador, la cookie guardada queda invalidada.")
            print("   Usa un solo navegador para MarketSnack, o pide un token de API.")
        print("   Chrome → app.marketsnack.com → F12 → Application → Cookies")
        print("   Copia _market_snack_session y remember_user_token a web/.env.local")
        return 2

    if exp is None:
        print("✅ MarketSnack: sesión válida (sin fecha de caducidad legible).")
        return 0

    days = (exp - now).total_seconds() / 86400
    fecha = exp.astimezone().strftime("%d-%b-%Y %H:%M")
    if days <= 0:
        print("❌ MarketSnack: el token caducó el %s." % fecha)
        return 2
    if days <= WARN_DAYS:
        print("⚠️  MarketSnack: la cookie caduca en %.1f días (%s)." % (days, fecha))
        print("   Renuévala antes de que el agente de Time & Sales deje de traer datos.")
        return 1
    print("✅ MarketSnack: sesión válida. Caduca en %.0f días (%s)." % (days, fecha))
    return 0


if __name__ == "__main__":
    sys.exit(main())
