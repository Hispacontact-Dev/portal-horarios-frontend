"use client";

import type { CSSProperties } from "react";
import { DayPattern } from "@/components/auth/DayPattern";
import { LiveClock } from "@/components/auth/LiveClock";
import { WeekPattern } from "@/components/auth/WeekPattern";
import { cn } from "@/lib/utils/cn";
import { LOGIN_MODULE_COPY, type LoginModule } from "@/lib/utils/login-module";

// La escena de Operaciones es oscura. En vez de duplicar clases, reasigna los tokens dentro de su
// contenedor: el reloj y los hairlines que ya existen se leen igual sobre el fondo oscuro.
type TokenOverrides = CSSProperties & Record<`--${string}`, string>;

const DARK_TOKENS: TokenOverrides = {
  "--text": "var(--bg)",
  "--accent": "var(--accent-200)",
  "--neutral-700": "var(--accent-200)",
  "--divider": "var(--accent-600)",
};

/** El lado ilustrado del login: la semana para Gestión Humana, el día para Operaciones. */
export function LoginScene({ module }: { module: LoginModule }) {
  const isOperacion = module === "operacion";
  const { label, tagline } = LOGIN_MODULE_COPY[module];

  return (
    <section
      aria-label="Módulo elegido"
      style={isOperacion ? DARK_TOKENS : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-10 px-5 py-6 text-[var(--text)] transition-colors duration-300 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:px-[clamp(32px,3.6vw,52px)] lg:py-11",
        isOperacion ? "bg-[var(--accent-900)]" : "bg-[var(--accent-150)]"
      )}
    >
      <div className="flex items-end justify-between gap-6">
        <div className="flex flex-col gap-3">
          <p className="font-heading text-[clamp(40px,5.8vw,84px)] font-semibold leading-[.95] tracking-[-.01em]">
            {label}
          </p>
          <p
            className={cn(
              "text-[15px] leading-snug lg:text-lg",
              isOperacion ? "text-[var(--accent)]" : "text-[var(--accent-700)]"
            )}
          >
            {tagline}
          </p>
        </div>
        <LiveClock />
      </div>

      {/* En celular solo queda el encabezado: el formulario tiene que verse sin desplazarse. */}
      <div key={module} className="anim-in hidden min-h-[320px] flex-1 lg:flex">
        {isOperacion ? <DayPattern /> : <WeekPattern />}
      </div>
    </section>
  );
}
