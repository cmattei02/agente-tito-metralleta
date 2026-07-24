"use client";

import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

const KEY = "tito-theme";

/** Lee el tema efectivo del DOM (lo fija el script inline del layout). */
function currentTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/**
 * Botón sol/luna. El tema se aplica en `<html data-theme>`; las variables CSS
 * de globals.css hacen el resto. La preferencia se guarda en localStorage y el
 * script inline del layout la aplica antes del primer pintado (sin parpadeo).
 */
export default function ThemeToggle() {
  // Arranca en "light" para que el HTML del servidor y el del cliente coincidan;
  // el valor real se sincroniza en el primer efecto.
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setTheme(currentTheme());
    setReady(true);
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Modo privado o storage bloqueado: el tema igual se aplica en esta sesión.
    }
    setTheme(next);
  };

  const isDark = theme === "dark";
  return (
    <button
      type="button"
      className="theme-btn"
      onClick={toggle}
      title={isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
      aria-label={isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
      // Hasta hidratar no sabemos el tema real: evita mostrar el icono equivocado.
      style={{ visibility: ready ? "visible" : "hidden" }}
    >
      {isDark ? "☀️" : "🌙"}
    </button>
  );
}
