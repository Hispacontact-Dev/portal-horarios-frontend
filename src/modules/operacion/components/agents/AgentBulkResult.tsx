"use client";

import Link from "next/link";

import { Button } from "@/components/ui/Button";
import { downloadCsv } from "@/lib/utils/csv";

import type { AgentBulkSubmitState } from "../../hooks/useAgentBulkSubmit";
import type { Campaign } from "../../types/campaign";
import type { AgentBulkRowReport } from "../../utils/agentBulkRead";
import {
  AGENT_FAILURES_HEADERS,
  agentBulkFailureRows,
  agentBulkFailuresFilename,
  collectAgentBulkFailures,
  type AgentBulkFailure,
  type AgentBulkFailureOrigin,
} from "../../utils/agentBulkFailures";
import { opsSectionByKey } from "../../utils/sections";

/**
 * En qué terminó la carga del lote, con qué corregir lo que no entró (T-021).
 *
 * **Lo que cuenta es lo que contestó el backend, no lo que la vista previa prometía.** La revisión
 * previa se hace contra una foto del maestro que puede tener minutos: un agente creado mientras se
 * llenaba el archivo aparece acá como fila saltada, y por eso cada una viaja con su línea y el motivo
 * que dio el backend, sin reescribirlo.
 *
 * **No hay "actualizados".** El desglose de T-021 los pedía, pero la carga masiva solo da de alta
 * —`POST /agentes/carga-masiva` devuelve `created` y `skipped`— y T-020 no llegó a ofrecer el modo
 * de actualizar existentes. Inventar un contador siempre en cero sería decir que esa operación
 * existe, así que se cuentan las tres clases que el flujo sí distingue. Un nombre que ya estaba
 * aparece como fila que el backend no cargó, con ese motivo: es lo más cerca que se puede estar de
 * "actualizados" sin que exista la operación.
 *
 * Solo presenta: qué filas no entraron y con qué motivo lo arma `utils/agentBulkFailures.ts`.
 */
interface AgentBulkResultProps {
  state: AgentBulkSubmitState;
  campaign: Campaign;
  /** Las filas leídas, para poder reconstruir en el archivo las que no quedaron cargadas. */
  rows: readonly AgentBulkRowReport[];
  /** Vuelve a dejar la pantalla lista para otro archivo. */
  onAnother: () => void;
}

const MUTED = "text-[var(--neutral-700)]";

/** Cómo se nombra cada clase al encabezar el motivo de su fila. */
const ORIGIN_LABELS: Record<AgentBulkFailureOrigin, string> = {
  // Sin nombrar al backend: quien corrige el archivo no tiene por qué saber qué es, y lo que
  // necesita saber es dónde se rechazó, no quién lo rechazó.
  backend: "Rechazada al cargarla",
  file: "Con error en el archivo",
  unsent: "Sin intentar",
};

function FailureItem({ failure }: { failure: AgentBulkFailure }) {
  const name = failure.cells.nombre_completo.trim();

  return (
    <li className="flex flex-col gap-0.5 border-l-2 border-[var(--accent-800)] pl-3">
      <p className="font-medium">
        Línea {failure.lineNumber}
        {name !== "" && <span className={`ml-1.5 font-normal ${MUTED}`}>{name}</span>}
      </p>
      <p className={MUTED}>
        {ORIGIN_LABELS[failure.origin]} · {failure.reason}
      </p>
    </li>
  );
}

/**
 * Un contador de filas que no entraron. Solo se monta con valor mayor que cero: una clase que no
 * pasó no es un dato, y cuatro ceros en fila harían buscar un problema que no hubo. El de creados
 * no usa esto porque se muestra siempre —incluido el cero, que ahí sí dice algo— y sin acento.
 */
function Count({ value, label }: { value: number; label: string }) {
  return (
    <p>
      <span className="font-heading text-[20px] font-semibold tabular-nums text-[var(--accent-800)]">
        {value}
      </span>
      <span className={`ml-1.5 ${MUTED}`}>{label}</span>
    </p>
  );
}

export function AgentBulkResult({ state, campaign, rows, onAnother }: AgentBulkResultProps) {
  const created = state.created.length;
  const failures = collectAgentBulkFailures({
    rows,
    skipped: state.skipped,
    stoppedAtLine: state.stoppedAtLine,
  });

  const byOrigin = (origin: AgentBulkFailureOrigin) =>
    failures.filter((failure) => failure.origin === origin).length;
  const fromBackend = byOrigin("backend");
  const fromFile = byOrigin("file");
  const unsent = byOrigin("unsent");

  const historyPath = opsSectionByKey("historial").path;

  function handleDownload() {
    downloadCsv(
      agentBulkFailuresFilename(campaign.name),
      [...AGENT_FAILURES_HEADERS],
      agentBulkFailureRows(failures),
    );
  }

  return (
    <div className="flex flex-col gap-3 text-[13px]">
      <div className="flex flex-wrap gap-5 border-y border-[var(--divider)] py-2.5">
        <p>
          <span className="font-heading text-[20px] font-semibold tabular-nums">{created}</span>
          <span className={`ml-1.5 ${MUTED}`}>
            {created === 1 ? "agente creado" : "agentes creados"}
          </span>
        </p>
        {/* Las mismas palabras que usa cada fila de la lista más abajo: con dos rótulos distintos
            para la misma clase, el número del resumen y la fila que lo explica no se reconocen como
            lo mismo. Ninguno cambia en plural: la frase ya sirve para una fila y para veinte. */}
        {fromBackend > 0 && <Count value={fromBackend} label="rechazadas al cargarlas" />}
        {fromFile > 0 && <Count value={fromFile} label="con error en el archivo" />}
        {unsent > 0 && <Count value={unsent} label="sin intentar" />}
      </div>

      {/* El corte va primero y como alerta: es lo único que deja el maestro en un estado que hay que
          ir a mirar, y decirlo después de los números haría leer el resultado como si estuviera
          completo. */}
      {state.stoppedAtLine !== null && (
        <div role="alert" className="flex flex-col gap-1 text-[var(--accent-800)]">
          {/* Sin mensaje propio cuando el corte es una sesión vencida: de eso ya avisó el cliente, y
              repetirlo acá sería el mismo problema contado dos veces. */}
          <p>
            {state.error === null
              ? "La carga se interrumpió antes de terminar."
              : `No se pudo terminar la carga: ${state.error.message}`}
          </p>
          <p>
            Se cortó en la línea {state.stoppedAtLine}: de ahí en adelante no se intentó nada, y esa
            tanda puede haber quedado cargada en parte. Revisá el maestro antes de volver a cargar el
            archivo, para no dar de alta dos veces a la misma gente.
          </p>
        </div>
      )}

      {failures.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {/* El total va en el título porque el resumen cuenta cada clase por separado: sin él,
              quien lee "2 rechazadas" y ve nueve filas listadas no sabe de dónde salieron las otras. */}
          <h4 className="font-semibold">
            {failures.length === 1
              ? "La fila que no quedó cargada"
              : `Las ${failures.length} filas que no quedaron cargadas`}
          </h4>
          <ul className="flex flex-col gap-2">
            {failures.map((failure) => (
              <FailureItem key={`${failure.origin}-${failure.lineNumber}`} failure={failure} />
            ))}
          </ul>
          {/* El archivo lleva las cinco columnas de la plantilla más el motivo, así que se corrige
              encima y se vuelve a elegir con el mismo botón: no hay que reconstruirlo a mano. */}
          <p className={`text-[12px] ${MUTED}`}>
            El archivo baja con las columnas de la plantilla y una de motivo: corregilo y volvé a
            elegirlo acá, sin tocar el original.
          </p>
          <div>
            <Button type="button" variant="secondary" onClick={handleDownload}>
              Descargar las filas que no entraron
            </Button>
          </div>
        </div>
      )}

      {state.error === null && failures.length === 0 && created > 0 && (
        <p className={MUTED}>Entró todo el archivo: ya están en el maestro de la campaña.</p>
      )}

      {/* El alta de cada agente queda registrada por el backend en la misma transacción que la crea,
          así que la trazabilidad que pide T-021 ya existe: lo que faltaba era poder llegar a ella
          desde acá. No hay un evento del lote entero, y por eso el enlace habla de las altas. */}
      {created > 0 && (
        <p className={MUTED}>
          Las altas quedaron registradas:{" "}
          <Link
            href={historyPath}
            className="underline underline-offset-2 hover:text-[var(--accent-700)]"
          >
            verlas en el historial
          </Link>
          .
        </p>
      )}

      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={onAnother}>
          Cargar otro archivo
        </Button>
      </div>
    </div>
  );
}
