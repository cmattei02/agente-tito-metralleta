import type { Metadata } from "next";
import { Space_Grotesk } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Tito Metralleta — Options AI",
  description: "AI Options Agent — scorecard, flujo y predicción.",
};

/**
 * Aplica el tema guardado ANTES del primer pintado. Sin esto la página
 * aparecería en claro y saltaría a oscuro al hidratar.
 */
const THEME_INIT = `(function(){try{var t=localStorage.getItem("tito-theme");if(!t)t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className={spaceGrotesk.className}>{children}</body>
    </html>
  );
}
