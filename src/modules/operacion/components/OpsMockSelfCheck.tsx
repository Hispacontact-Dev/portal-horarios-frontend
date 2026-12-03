"use client";

import { ErrorState } from "@/components/ui/ErrorState";
import { Spinner } from "@/components/ui/Spinner";

import { useOpsMockSelfCheck } from "../hooks/useOpsMockSelfCheck";
import type { ProbeableSectionKey } from "../utils/sections";

interface OpsMockSelfCheckProps {
  sectionKey: ProbeableSectionKey;
}

/**
 * Panel de auto-chequeo del mock: una fila por ruta que esta sub-pestaña va a usar, con lo que
 * contestó.
 *
 * Es andamiaje de T-006, no una pantalla del producto: solo se pinta con el flag de mocks activo y
 * se va junto con `OpsSectionPlaceholder` cuando la sub-pestaña tenga su vista. Un ❌ acá es la
 * señal de que falta mockear esa ruta o de que la fixture se desvió del contrato.
 */
export function OpsMockSelfCheck({ sectionKey }: OpsMockSelfCheckProps) {
  const { state, retry } = useOpsMockSelfCheck(sectionKey);

  const results = state.status === "success" || state.status === "empty" ? state.data : [];
  const failed = results.filter((it) => !it.ok).length;

  return (
    <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
          Datos de ejemplo activos
        </h2>
        <span className="text-[11px] text-[var(--neutral-700)]">
          {results.length === 0
            ? "auto-chequeo del mock"
            : `${results.length - failed}/${results.length} rutas responden`}
        </span>
      </header>

      {state.status === "loading" && (
        <div
          role="status"
          className="flex items-center gap-2 py-4 text-[13px] text-[var(--neutral-700)]"
        >
          <Spinner />
          <span>Chequeando las rutas de esta sub-pestaña…</span>
        </div>
      )}

      {state.status === "error" && <ErrorState message={state.error.message} onRetry={retry} />}

      {results.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {results.map((result) => (
            <li
              key={result.label}
              className="flex items-baseline gap-2 font-mono text-[12px] leading-5"
            >
              <span aria-hidden>{result.ok ? "✅" : "❌"}</span>
              <span className="sr-only">{result.ok ? "Responde:" : "Falla:"}</span>
              <span className="min-w-0 shrink-0 text-[var(--text)]">{result.label}</span>
              <span className="min-w-0 flex-1 truncate text-[var(--neutral-700)]" title={result.detail}>
                {result.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
