"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";

import { weekDatesOf } from "../../engine/week";
import { useRestBulkAssignment } from "../../hooks/useRestBulkAssignment";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { IsoDate } from "../../types/primitives";
import { formatOpsDayLabel } from "../../utils/format";
import {
  validateRestBulk,
  type RestBulkErrors,
  type RestBulkField,
  type RestBulkValues,
} from "../../utils/restBulkAssignment";
import { AgentMultiSelect } from "../shared/AgentMultiSelect";
import { RestBulkAssignmentReview } from "./RestBulkAssignmentReview";

/**
 * Asignar el descanso de un día a varios agentes de una vez (T-044).
 *
 * **Dos etapas**, igual que la asignación masiva de turnos: el formulario arma la selección y la
 * revisión dice, agente por agente, quién recibe el descanso, a quién se omite y quién choca con la
 * programación. Recién ahí se confirma.
 *
 * **El día sale de la semana que se está mirando**, con una lista y no con una fecha libre: es la
 * semana que la matriz de atrás muestra, así que el resultado se ve al cerrar el panel.
 */
interface RestBulkAssignmentFormProps {
  campaignId: string;
  weekStart: IsoDate;
  /** Los estados habilitados: con uno retirado el backend rechaza el lote entero. */
  statuses: readonly AbsenceStatus[];
  /**
   * Se llama cuando el envío terminó, haya salido bien o no: una falla a mitad de la escritura puede
   * haber dejado una parte, y la matriz de atrás tiene que mostrarla. No cierra el panel.
   */
  onSettled: () => void;
  onClose: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

export function RestBulkAssignmentForm({
  campaignId,
  weekStart,
  statuses,
  onSettled,
  onClose,
}: RestBulkAssignmentFormProps) {
  const titleId = useId();
  const agentsLabelId = useId();
  const agentsErrorId = useId();
  const [values, setValues] = useState<RestBulkValues>({
    agentIds: [],
    date: "",
    // Con un solo estado en circulación no hay nada que elegir.
    statusId: statuses.length === 1 ? statuses[0].id : "",
  });
  const [errors, setErrors] = useState<RestBulkErrors>({});
  const [stage, setStage] = useState<"form" | "review">("form");
  const bulk = useRestBulkAssignment(campaignId, weekStart);

  function setField<K extends RestBulkField>(field: K, value: RestBulkValues[K]) {
    setValues((prev) => ({ ...prev, [field]: value }));
    // El mensaje de ese campo se va al tocarlo, igual que en el resto de los formularios.
    setErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateRestBulk(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setStage("review");
    void bulk.review(values);
  }

  function handleBack() {
    // Lo revisado dejó de ser lo que se va a mandar.
    bulk.reset();
    setStage("form");
  }

  async function handleConfirm() {
    await bulk.assign(values);
    onSettled();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,560px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {stage === "form"
          ? "Asignar descansos"
          : bulk.assignedCount !== null
            ? "Resultado del lote"
            : "Revisar el lote"}
      </h2>

      {stage === "review" ? (
        <div className="mt-4">
          <RestBulkAssignmentReview
            date={values.date}
            statusName={statuses.find((it) => it.id === values.statusId)?.name ?? "elegido"}
            bulk={bulk}
            onReview={() => void bulk.review(values)}
            onBack={handleBack}
            onConfirm={() => void handleConfirm()}
            onClose={onClose}
          />
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
          <div
            role="group"
            aria-labelledby={agentsLabelId}
            className="flex flex-col gap-1.5"
            {...(errors.agentIds === undefined ? {} : { "aria-describedby": agentsErrorId })}
          >
            <span id={agentsLabelId} className="text-[13px] text-[var(--text)]">
              Agentes
            </span>
            <AgentMultiSelect
              campaignId={campaignId}
              value={values.agentIds}
              onChange={(agentIds) => setField("agentIds", agentIds)}
            />
            {errors.agentIds !== undefined && (
              <p id={agentsErrorId} className={FIELD_ERROR_CLASS} role="alert">
                {errors.agentIds}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={LABEL_CLASS}>
              Día
              <Select
                value={values.date}
                onChange={(event) => setField("date", event.target.value)}
              >
                <option value="">Elegir día…</option>
                {weekDatesOf(weekStart).map((date) => (
                  <option key={date} value={date}>
                    {formatOpsDayLabel(date)}
                  </option>
                ))}
              </Select>
              <span className={HINT_CLASS}>Los días de la semana que estás mirando.</span>
              {errors.date !== undefined && (
                <span className={FIELD_ERROR_CLASS} role="alert">
                  {errors.date}
                </span>
              )}
            </label>

            <label className={LABEL_CLASS}>
              Estado
              <Select
                value={values.statusId}
                onChange={(event) => setField("statusId", event.target.value)}
              >
                <option value="">Elegir estado…</option>
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.name}
                  </option>
                ))}
              </Select>
              <span className={HINT_CLASS}>Con qué queda registrado el descanso.</span>
              {errors.statusId !== undefined && (
                <span className={FIELD_ERROR_CLASS} role="alert">
                  {errors.statusId}
                </span>
              )}
            </label>
          </div>

          <footer className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit">Revisar el lote</Button>
          </footer>
        </form>
      )}
    </div>
  );
}
