"use client";

import { useId } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { downloadCsv } from "@/lib/utils/csv";

import type { Activity } from "../../types/activity";
import type { Campaign } from "../../types/campaign";
import {
  activitiesBreakingSeparator,
  ACTIVITY_SEPARATOR,
  AGENT_TEMPLATE_HEADERS,
  agentTemplateFilename,
  agentTemplateRows,
} from "../../utils/agentBulkTemplate";
import { OpsSkeleton } from "../shared/OpsSkeleton";
import { AgentBulkReview } from "./AgentBulkReview";

/**
 * El cargue masivo de agentes de punta a punta: la plantilla y cómo llenarla (T-018), y debajo
 * revisar, corregir y cargar el archivo (T-019 y T-020).
 *
 * **La ayuda está acá y no dentro del archivo** porque un CSV no tiene hojas: las campañas y las
 * actividades válidas se leen en pantalla, contra el catálogo que acaba de llegar del backend, en
 * vez de viajar dentro de un archivo que envejece apenas alguien agrega una actividad.
 *
 * **Sin catálogo no se descarga nada.** Las filas de ejemplo llevan la campaña y las actividades
 * reales; con la lectura caída, la plantilla saldría con una celda vacía donde va lo único que no se
 * puede adivinar, y la persona se enteraría recién al cargarla.
 *
 * Solo presenta: el formato lo fija `utils/agentBulkTemplate.ts` y el catálogo lo pide la vista.
 */
interface AgentBulkTemplateProps {
  /** La campaña de la plantilla: de ella salen las filas de ejemplo y la lista de actividades. */
  campaign: Campaign;
  /** Las campañas habilitadas, que son los valores que acepta la columna `campana`. */
  campaigns: readonly Campaign[];
  /** El catálogo de la campaña; se listan las habilitadas, que son las que el alta acepta. */
  activities: readonly Activity[];
  activitiesLoading: boolean;
  activitiesError: ClassifiedError | null;
  onReloadActivities: () => void;
  onClose: () => void;
  /** Cuántos agentes entraron con la carga, para refrescar el maestro que está atrás (T-020). */
  onLoaded: (created: number) => void;
  /** Hay un envío en curso: la ventana no se puede cerrar hasta que termine. */
  isSending: boolean;
  onSendingChange: (isSending: boolean) => void;
}

/** Qué va en cada columna. El orden es el de `AGENT_TEMPLATE_HEADERS`. */
const COLUMN_HELP: readonly { column: string; help: string }[] = [
  { column: "nombre_completo", help: "Nombre y apellido del agente. Obligatorio." },
  { column: "campana", help: "El nombre de la campaña, tal como figura abajo. Obligatorio." },
  {
    column: "actividades",
    help: `Los nombres de las actividades que el agente puede realizar, separados por "${ACTIVITY_SEPARATOR}". Puede ir vacío.`,
  },
  {
    column: "horas_semanales",
    help: "Horas contratadas por semana. Admite media hora (37.5) y tiene que ser mayor a cero.",
  },
  {
    // El backend resuelve esta columna contra la colección de usuarios, así que no acepta un correo
    // ni un nombre: va el identificador interno, que al llenar una planilla nadie tiene a mano. Por
    // eso la plantilla la trae vacía y la ayuda dice qué hacer en su lugar.
    column: "usuario",
    help: "Dejalo vacío: el agente se crea sin acceso al portal y se lo vinculás después desde la edición, que es donde se elige el usuario.",
  },
];

const MUTED = "text-[var(--neutral-700)]";

export function AgentBulkTemplate({
  campaign,
  campaigns,
  activities,
  activitiesLoading,
  activitiesError,
  onReloadActivities,
  onClose,
  onLoaded,
  isSending,
  onSendingChange,
}: AgentBulkTemplateProps) {
  const titleId = useId();
  const usable = activities.filter((activity) => activity.is_enabled);
  const breaking = activitiesBreakingSeparator(activities);
  // El catálogo vacío no impide descargar: un agente sin actividades es un alta válida, y la columna
  // igual tiene que estar en el archivo. Lo que impide descargar —y validar— es no saber si está
  // vacío: sin catálogo, toda actividad del archivo saldría como inexistente.
  const catalogReady = !activitiesLoading && activitiesError === null;

  function handleDownload() {
    downloadCsv(
      agentTemplateFilename(campaign),
      [...AGENT_TEMPLATE_HEADERS],
      agentTemplateRows(campaign, activities),
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,620px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        Carga masiva de agentes
      </h2>
      <p className={`mt-1.5 text-[12px] ${MUTED}`}>
        Descargá la plantilla, llenala con una fila por agente y guardala como CSV.{" "}
        {/* El backend no puede distinguir una fila de ejemplo de un agente de verdad: si quedan,
            "Nombre Apellido" se da de alta. Va en el intro y no en una nota al pie por eso mismo. */}
        <strong className="text-[var(--text)]">
          Borrá las dos filas de ejemplo antes de cargarla
        </strong>{" "}
        y no cambies la fila de encabezados ni el orden de las columnas.
      </p>

      <div className="mt-4 flex flex-col gap-4 text-[13px] text-[var(--text)]">
        <section className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold">Las columnas</h3>
          <dl className="flex flex-col gap-1.5">
            {COLUMN_HELP.map(({ column, help }) => (
              <div key={column} className="flex flex-wrap items-baseline gap-2">
                <dt className="font-medium tabular-nums">{column}</dt>
                <dd className={MUTED}>{help}</dd>
              </div>
            ))}
          </dl>
          {/* La columna que la lectura numera sola: decirlo evita que alguien la agregue a mano y
              deje el archivo con una columna de más. */}
          <p className={`text-[12px] ${MUTED}`}>
            No agregues una columna de número de fila: la posición de cada fila en el archivo es la
            que se usa para reportar un error.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold">Campañas válidas</h3>
          <p>{campaigns.map((it) => it.name).join(", ")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold">Actividades de {campaign.name}</h3>

          {/* El catálogo es una lectura aparte y puede fallar sola. Mientras no se sepa qué
              actividades hay, no se puede ni listar la ayuda ni armar el ejemplo. */}
          {activitiesLoading && <OpsSkeleton rows={2} label="Cargando actividades de la campaña…" />}

          {activitiesError !== null && (
            <ErrorState message={activitiesError.message} onRetry={onReloadActivities} />
          )}

          {!activitiesLoading && activitiesError === null && (
            <>
              {usable.length === 0 ? (
                <p className={MUTED}>
                  Esta campaña no tiene actividades habilitadas: la columna de actividades va vacía y
                  a los agentes cargados no se les va a poder programar nada todavía.
                </p>
              ) : (
                <p>{usable.map((it) => it.name).join(", ")}</p>
              )}

              {breaking.length > 0 && (
                <p className="text-[var(--accent-800)]">
                  {breaking.length === 1
                    ? `La actividad "${breaking[0]}" lleva un "${ACTIVITY_SEPARATOR}" en el nombre`
                    : `Estas actividades llevan un "${ACTIVITY_SEPARATOR}" en el nombre: ${breaking.join(", ")}`}
                  . En la columna de actividades se leerían partidas en dos, así que conviene
                  renombrarlas antes de cargar el archivo.
                </p>
              )}
            </>
          )}

          <p className={`text-[12px] ${MUTED}`}>
            Las actividades de un agente tienen que ser de su campaña: una de otra campaña hace que
            esa fila se salte.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold">Qué pasa al cargar el archivo</h3>
          {/* Son dos comportamientos distintos y confundirlos es caro: con un dato de negocio malo
              entra el resto del archivo, pero con una celda mal formada el backend rechaza el lote
              entero antes de dar de alta a nadie (`AgentBulkInput` lo valida con Pydantic, y
              `bulk_create_agents` solo atrapa los cuatro errores de negocio). */}
          <p className={MUTED}>
            Las filas con un dato que no existe —campaña, actividad, usuario— o con un nombre ya
            usado en esa campaña <strong>se saltan de a una</strong>: el resto del archivo se da de
            alta igual y cada fila saltada se informa con su número y el motivo. Los agentes se crean
            activos.
          </p>
          <p className={MUTED}>
            En cambio, una celda mal formada —el nombre vacío, las horas en cero o con letras— hace
            que <strong>se rechace el archivo completo</strong>, sin dar de alta a nadie. Por eso
            conviene revisar esas columnas antes de cargarlo.
          </p>
        </section>

        {/* Revisar, corregir y cargar pasa acá mismo, debajo de la ayuda: es el orden en que se usa
            la pantalla —descargar la plantilla, llenarla, volver y cargarla— y así lo corregido queda
            a la vista del resumen que lo cuenta. */}
        <AgentBulkReview
          campaign={campaign}
          activities={activities}
          activitiesReady={catalogReady}
          onLoaded={onLoaded}
          onSendingChange={onSendingChange}
        />
      </div>

      <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
        {/* Cerrar con el envío a mitad de camino desmonta el panel, se lleva el resultado y deja el
            archivo listo para mandarse de nuevo: el botón se apaga, igual que el Escape y el clic
            afuera, que los sostiene la vista. */}
        <Button type="button" variant="secondary" onClick={onClose} disabled={isSending}>
          Cerrar
        </Button>
        <Button type="button" onClick={handleDownload} disabled={!catalogReady}>
          Descargar plantilla
        </Button>
      </div>
    </div>
  );
}
