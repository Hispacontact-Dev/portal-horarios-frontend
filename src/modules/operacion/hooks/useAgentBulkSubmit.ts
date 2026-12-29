"use client";

import { useRef, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

import { bulkCreateAgents } from "../api/agents";
import type { Agent, AgentBulkRow, AgentBulkSkipped } from "../types/agent";

/**
 * El envío del lote de carga masiva, tanda por tanda (T-020).
 *
 * **No usa `useAsyncAction`**, que es la base del resto de las escrituras del módulo, porque ese hook
 * modela *una* llamada: su estado es idle/submitting/success/error y no tiene dónde contar nueve
 * tandas de cincuenta filas. Lo que sí respeta es su contrato: un envío a la vez con guarda síncrona,
 * y `classifyError` para no tragarse el 401 que el cliente ya maneja global.
 *
 * **Tampoco reintenta solo.** Si una tanda falla, el envío se detiene y lo dice: el endpoint crea
 * fila por fila, así que una tanda cortada a mitad de camino pudo haber dado de alta a parte de su
 * gente, y repetirla duplicaría a esos. Quién sigue y quién no lo decide la persona mirando la lista.
 *
 * ```tsx
 * const submit = useAgentBulkSubmit();
 * await submit.send(rows);
 * ```
 */

/**
 * Cuántas filas van por llamada.
 *
 * El endpoint acepta el archivo entero —no es todo o nada, devuelve creados y saltados—, así que
 * partirlo es para poder mostrar avance: una sola llamada de trescientas filas deja la pantalla sin
 * nada que contar hasta que termina.
 */
export const AGENT_BULK_BATCH_SIZE = 50;

export interface AgentBulkSubmitState {
  status: "idle" | "sending" | "done";
  /** Filas ya intentadas, sobre el total elegido: es el avance que se muestra. */
  sent: number;
  total: number;
  /** Lo que el backend fue creando, acumulado entre tandas. */
  created: readonly Agent[];
  /** Las filas que el backend saltó, con su línea del archivo y el motivo. */
  skipped: readonly AgentBulkSkipped[];
  /**
   * Por qué se cortó, o `null`.
   *
   * `null` con `stoppedAtLine` puesto es el corte que el cliente ya anunció por su cuenta —la sesión
   * vencida—: hubo corte, pero el mensaje no va acá para no decir dos veces lo mismo.
   */
  error: ClassifiedError | null;
  /**
   * La primera línea de la tanda que falló, o `null` si no falló ninguna.
   *
   * De ahí en adelante no se intentó nada; **esa misma tanda** pudo haber entrado en parte, porque
   * el backend crea de a una fila.
   */
  stoppedAtLine: number | null;
}

const IDLE: AgentBulkSubmitState = {
  status: "idle",
  sent: 0,
  total: 0,
  created: [],
  skipped: [],
  error: null,
  stoppedAtLine: null,
};

export function useAgentBulkSubmit() {
  const [state, setState] = useState<AgentBulkSubmitState>(IDLE);
  // Igual que `useAsyncAction`: la guarda es un ref y no estado, porque un segundo click disparado
  // antes del próximo render tiene que leer el valor ya actualizado.
  const sendingRef = useRef(false);

  /** Envía y devuelve en qué terminó, para que quien lo llama pueda avisar sin releer el estado. */
  async function send(rows: readonly AgentBulkRow[]): Promise<AgentBulkSubmitState> {
    if (sendingRef.current || rows.length === 0) return IDLE;
    sendingRef.current = true;

    const created: Agent[] = [];
    const skipped: AgentBulkSkipped[] = [];
    setState({ ...IDLE, status: "sending", total: rows.length });

    for (let start = 0; start < rows.length; start += AGENT_BULK_BATCH_SIZE) {
      const batch = rows.slice(start, start + AGENT_BULK_BATCH_SIZE);

      try {
        const result = await bulkCreateAgents(batch);
        created.push(...result.created);
        skipped.push(...result.skipped);
      } catch (error) {
        const classified = classifyError(error);
        sendingRef.current = false;

        // Sesión vencida o petición abortada: el cliente ya se encarga, y dejar un error en pantalla
        // encima de eso sería un segundo mensaje sobre lo mismo.
        //
        // **Pero solo si no entró nada.** Con tandas anteriores ya creadas, volver a `idle` borraría
        // la única señal de que hay agentes nuevos y dejaría el archivo listo para mandarse de nuevo,
        // que es exactamente cómo se duplican. En ese caso se cierra como corte, sin mensaje de
        // error: lo que pasó ya lo avisó el cliente.
        if (classified === null && created.length === 0 && skipped.length === 0) {
          setState(IDLE);
          return IDLE;
        }

        const stopped: AgentBulkSubmitState = {
          status: "done",
          sent: start,
          total: rows.length,
          created,
          skipped,
          error: classified,
          stoppedAtLine: batch[0]?.row_number ?? null,
        };
        setState(stopped);
        return stopped;
      }

      // Las copias son a propósito: el arreglo que se sigue llenando no sirve como estado, porque
      // mutarlo no vuelve a renderizar y el avance se quedaría quieto hasta la última tanda.
      setState({
        status: "sending",
        sent: start + batch.length,
        total: rows.length,
        created: [...created],
        skipped: [...skipped],
        error: null,
        stoppedAtLine: null,
      });
    }

    sendingRef.current = false;
    const finished: AgentBulkSubmitState = {
      status: "done",
      sent: rows.length,
      total: rows.length,
      created,
      skipped,
      error: null,
      stoppedAtLine: null,
    };
    setState(finished);
    return finished;
  }

  function reset(): void {
    sendingRef.current = false;
    setState(IDLE);
  }

  return { state, send, reset };
}
