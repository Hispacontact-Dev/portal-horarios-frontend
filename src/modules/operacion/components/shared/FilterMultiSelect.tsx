"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils/cn";

import { normalizeSearchText } from "../../utils/agentsFilters";

export interface FilterOption {
  id: string;
  label: string;
}

/**
 * Un filtro de varios valores en un botón que despliega su lista.
 *
 * Desplegado y no a la vista porque una campaña tiene más de cien agentes. Cada casilla se aplica al
 * tocarla: no hay un "Aplicar" que apretar después.
 */
interface FilterMultiSelectProps {
  label: string;
  options: readonly FilterOption[];
  value: readonly string[];
  onToggle: (id: string) => void;
}

// Con menos opciones se encuentran mirando, y el buscador sería un campo de más.
const SEARCH_FROM = 9;

export function FilterMultiSelect({ label, options, value, onToggle }: FilterMultiSelectProps) {
  const [isOpen, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    function handlePointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handlePointer);
    return () => document.removeEventListener("mousedown", handlePointer);
  }, [isOpen]);

  const visible = useMemo(() => {
    const needle = normalizeSearchText(query.trim());
    if (needle === "") return options;
    return options.filter((option) => normalizeSearchText(option.label).includes(needle));
  }, [options, query]);

  const selected = new Set(value);

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        // Salir con Tab la cierra. Sin destino es un clic en algo que no toma foco, y de eso se ocupa
        // el `mousedown`.
        const target = event.relatedTarget;
        if (target !== null && !event.currentTarget.contains(target)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !isOpen) return;
        // Dentro de un diálogo, este Escape cierra la lista y no el diálogo.
        event.stopPropagation();
        setOpen(false);
        // El foco estaba en la lista que se va: sin esto cae en el `<body>`.
        buttonRef.current?.focus();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        onClick={() => {
          setQuery("");
          setOpen((it) => !it);
        }}
        className={cn(
          "h-[34px] border px-3 text-[13px] hover:bg-[var(--accent-100)]",
          value.length > 0
            ? "border-[var(--accent)] font-semibold text-[var(--accent-700)]"
            : "border-[var(--divider)] text-[var(--text)]",
        )}
      >
        {label}
        {value.length > 0 && ` (${value.length})`} <span aria-hidden="true">▾</span>
      </button>

      {isOpen && (
        <div
          role="group"
          aria-label={label}
          className="absolute left-0 top-full z-40 mt-1 w-[280px] border border-[var(--divider)] bg-[var(--bg)] p-2 shadow-lg"
        >
          {options.length >= SEARCH_FROM && (
            <Input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar…"
              aria-label={`Buscar en ${label.toLowerCase()}`}
              className="mb-2 w-full"
            />
          )}
          {visible.length === 0 ? (
            <p className="px-1 py-2 text-[12px] text-[var(--neutral-700)]">Sin resultados</p>
          ) : (
            <ul className="max-h-[260px] overflow-y-auto">
              {visible.map((option) => (
                <li key={option.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-1 py-1.5 text-[13px] text-[var(--text)] hover:bg-[var(--accent-100)]">
                    <input
                      type="checkbox"
                      checked={selected.has(option.id)}
                      onChange={() => onToggle(option.id)}
                      className="h-3.5 w-3.5 accent-[var(--accent-700)]"
                    />
                    {option.label}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
