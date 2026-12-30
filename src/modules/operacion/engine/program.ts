// Aplicar el turno a la grilla de programación (T-039): convertir la jornada asignada en la base
// editable del día.
//
// Son las dos mitades de lo mismo:
//
//   - `buildDayCells` **lee**: expande el día a una celda por franja, marcando cuáles caen fuera de
//     la jornada. Es la forma que pinta la grilla (T-050).
//   - `applyShiftToDay` **escribe**: genera los tramos del día desde la jornada y los descansos del
//     turno, conservando lo que ya estaba asignado.
//
// Las dos son lógica pura y reciben el rango operativo y el tamaño de franja de la campaña: acá no
// se asume ni 07:00–20:30 ni 30 minutos, igual que en `slots.ts`.
//
// **Todo intervalo es semiabierto `[inicio, fin)`**, la misma regla que el resto del motor.

import type { SlotMinutes, TimeRange } from "../types/primitives";
import type { DayProgram, ProgramCellContent, ProgramSegment, ProgramCell } from "../types/program";
import type { ShiftBreak, ShiftBreakKind } from "../types/shift";
import { buildSlots, overlaps, slotCount } from "./slots";
import { minutesOf, timeOf } from "./time";

/**
 * Una celda de la grilla, con el dato que `ProgramCell` no puede expresar.
 *
 * El modelo del backend tiene **un solo** `content: null` para dos situaciones que en pantalla son
 * distintas: la franja fuera de la jornada —ahí no hay nada que cubrir— y la franja dentro de la
 * jornada todavía sin programar, donde falta trabajo por asignar. Son dos de los cuatro estilos de
 * celda de T-009 (`blocked` y `empty`), y distinguirlas necesita mirar también el turno del día.
 *
 * Por eso esto **extiende** `ProgramCell` en vez de cambiarlo: el tipo del contrato se queda como
 * está —refleja lo que manda el backend, no lo que necesita la UI— y el bit derivado se agrega
 * acá, que es donde vive lo derivado.
 */
export interface DayGridCell extends ProgramCell {
  /**
   * `true` cuando la franja cae fuera de la jornada del agente ese día, o cuando no tiene jornada.
   *
   * **No vacía `content`.** Una celda bloqueada con contenido es un día que quedó desalineado de su
   * turno —se reasignó la jornada después de programar— y es justo lo que hay que poder ver:
   * esconderlo haría que la grilla mostrara un día limpio mientras el backend guarda tramos que
   * nadie puede cubrir. Quien los quiere sacar es `applyShiftToDay`.
   *
   * La excepción es el día de descanso: también va bloqueado y con contenido, pero ese contenido es
   * el estado del descanso y no un tramo desalineado.
   */
  blocked: boolean;
}

/** El estado con el que se pinta un día de descanso, o `null` si no descansa o no se sabe cuál es. */
export function restContent(day: DayProgram): ProgramCellContent | null {
  if (!day.is_rest || day.rest_status_id === null) return null;
  return { kind: "absence", status_id: day.rest_status_id };
}

/**
 * El día expandido a una celda por franja: agentes en filas, franjas en columnas (brief §8).
 *
 * El rango y el tamaño de franja son de la **campaña** (`operating_start` / `operating_end` /
 * `slot_minutes` de `WeekProgram`), así que todas las filas de la grilla tienen las mismas columnas
 * aunque cada agente tenga su propia jornada.
 *
 * Las franjas sobrantes del rango operativo no son columnas: con cierre 20:30 y franjas de 60
 * minutos, los últimos 30 minutos quedan afuera, igual que en `buildSlots`.
 */
export function buildDayCells(
  day: DayProgram,
  range: TimeRange,
  slotMinutes: SlotMinutes,
): DayGridCell[] {
  return buildSlots(range, slotMinutes).map((slot) => {
    const slotRange: TimeRange = { start: slot.slot_start, end: slot.slot_end };
    // El descanso ocupa el día completo y le gana a lo programado: los tramos que el día conserve no
    // se están cumpliendo, así que pintarlos mostraría trabajo donde no lo hay (T-048).
    if (day.is_rest) return { ...slot, blocked: true, content: restContent(day) };

    // Los tramos guardados están alineados a la rejilla —el backend responde 422 a los que no—, así
    // que para una franja hay a lo sumo un tramo que la cruza. Con datos viejos desalineados gana el
    // primero, y el resto se ve igual porque la celda queda ocupada.
    const segment = day.segments.find((it) => overlaps(slotRange, it));

    return {
      ...slot,
      blocked: day.shift === null || !overlaps(slotRange, day.shift),
      content: segment?.content ?? null,
    };
  });
}

/**
 * Con qué estado de ausencia se programa cada descanso del turno.
 *
 * Los pide el llamador porque **no hay forma de deducirlos**: el turno dice `kind: "break" | "lunch"`
 * y el catálogo de estados de ausencia es `id`, `name` y `blocks_shifts` —sin discriminante—, así que
 * no hay con qué emparejarlos. Emparejar por nombre se rompería apenas Planeación renombre
 * "Almuerzo", que es suyo y puede hacerlo. Hasta que el backend marque qué estado cumple cada papel,
 * los elige quien aplica el turno.
 */
export interface ShiftBreakStatusIds {
  break: string;
  lunch: string;
}

export interface ApplyShiftOptions {
  /** Los descansos intradía del turno, tal como los entrega su plantilla. */
  breaks: readonly ShiftBreak[];
  statusIds: ShiftBreakStatusIds;
  /** El rango operativo de la campaña: la rejilla a la que todo tramo tiene que quedar alineado. */
  range: TimeRange;
  slotMinutes: SlotMinutes;
}

export interface ApplyShiftResult {
  /** Los tramos del día, en orden y listos para `PUT /programacion/guardar`. */
  segments: ProgramSegment[];
  /** Cuántos tramos ya asignados desaparecieron: quedaron fuera de la jornada o bajo un descanso. */
  dropped: number;
  /** Cuántos sobrevivieron con menos tiempo del que tenían. */
  clipped: number;
}

/**
 * Los tramos con los que queda el día al aplicarle su turno, listo para asignar actividades.
 *
 * Tres cosas que no se ven en la firma:
 *
 * 1. **La jornada sale de `day.shift`, no de la plantilla.** Quién trabaja de cuándo a cuándo ya lo
 *    decidieron T-036 y T-037, y vive en `ops_shift_assignments`; guardar tramos contra una jornada
 *    distinta de la asignada dejaría celdas con contenido del lado bloqueado de la grilla. De la
 *    plantilla elegida se toman **solo los descansos**, que es el dato que la jornada guardada no
 *    tiene.
 * 2. **Las franjas sin programar no son un tramo.** Una franja dentro de la jornada y sin contenido
 *    es la ausencia de un tramo, no un tramo vacío: así es como la grilla queda "lista para asignar
 *    actividades" y no "llena de nada".
 * 3. **Todo lo que sale está alineado a la rejilla de la campaña.** El backend responde 422 a un
 *    tramo desalineado, así que la jornada se recorta hacia adentro y los descansos hacia afuera
 *    hasta el borde de franja más cercano. Un break de 15 minutos a las 10:00 en una grilla de 30
 *    ocupa la franja 10:00–10:30 entera: media franja no es una columna.
 *
 * Devuelve `null` cuando el día no tiene jornada —descanso o sin turno asignado—: ahí no hay nada
 * que aplicar y el día se deja como está, en vez de vaciarlo.
 */
export function applyShiftToDay(
  day: DayProgram,
  { breaks, statusIds, range, slotMinutes }: ApplyShiftOptions,
): ApplyShiftResult | null {
  if (day.shift === null) return null;

  const anchor = minutesOf(range.start);
  // El final de la rejilla, que no es `range.end`: las franjas incompletas del cierre no son
  // columnas, así que tampoco son tramos programables.
  const gridEnd = anchor + slotCount(range, slotMinutes) * slotMinutes;
  const snapUp = (minutes: number) =>
    anchor + Math.ceil((minutes - anchor) / slotMinutes) * slotMinutes;
  const snapDown = (minutes: number) =>
    anchor + Math.floor((minutes - anchor) / slotMinutes) * slotMinutes;

  // La jornada se recorta **hacia adentro**: una jornada que arranca a las 07:15 en franjas de 30
  // empieza a programarse a las 07:30, porque los 15 minutos sueltos no completan una franja. Y se
  // acota a la rejilla, que es lo que vuelve inofensiva una jornada que se sale del rango operativo
  // de la campaña.
  const windowStart = Math.max(anchor, snapUp(minutesOf(day.shift.start)));
  const windowEnd = Math.min(gridEnd, snapDown(minutesOf(day.shift.end)));

  if (windowEnd <= windowStart) {
    // La jornada no llega a cubrir una franja entera de esta campaña: no hay día que generar, y lo
    // que hubiera quedado programado ya no tiene dónde ir.
    return { segments: [], dropped: day.segments.length, clipped: 0 };
  }

  const breakWindows = buildBreakWindows(breaks, statusIds, {
    windowStart,
    windowEnd,
    snapUp,
    snapDown,
  });

  let dropped = 0;
  let clipped = 0;
  const kept: Span[] = [];

  // Lo ya asignado se conserva, se recorta o se descarta, y **las actividades y las ausencias pasan
  // por la misma regla**: una ausencia ya registrada —un permiso, una capacitación— es tan "ya
  // asignado" como una actividad, y descartarla por no ser actividad borraría un dato que alguien
  // cargó a mano. El descanso del turno le gana a las dos, porque viene de la jornada.
  for (const segment of day.segments) {
    const start = minutesOf(segment.start);
    const end = minutesOf(segment.end);
    const inside = { start: Math.max(start, windowStart), end: Math.min(end, windowEnd) };

    if (inside.end <= inside.start) {
      dropped += 1;
      continue;
    }

    const pieces = subtractAll(inside, breakWindows);
    const survived = pieces.reduce((total, piece) => total + (piece.end - piece.start), 0);
    // Lo que le sacó un descanso **del mismo contenido** no se perdió: se vuelve a generar igual.
    // Sin esto, aplicar dos veces el mismo turno informaría los descansos de la primera vez como
    // tramos descartados, y reaplicar es justamente lo que el desglose de T-039 pide que no rompa.
    const regenerated = coveredMinutes(
      inside,
      breakWindows.filter((it) => sameContent(it.content, segment.content)),
    );
    const lost = end - start - survived - regenerated;

    if (pieces.length === 0) {
      // Nada sobrevivió. Si todo lo que cubría ya lo cubre un descanso idéntico, el tramo está
      // regenerado y no hay nada que contar ni que volver a agregar.
      if (lost > 0) dropped += 1;
      continue;
    }

    // Sobrevivió con menos tiempo: lo recortó el borde de la jornada, un descanso, o los dos.
    if (lost > 0) clipped += 1;

    for (const piece of pieces) kept.push({ ...piece, content: segment.content });
  }

  const segments = [...breakWindows, ...kept]
    .sort((a, b) => a.start - b.start)
    .map(toSegment);

  return { segments, dropped, clipped };
}

export interface AppliedDay {
  day: DayProgram;
  segments: ProgramSegment[];
}

export interface ApplyShiftToDaysResult {
  /** Un elemento por agente-día que quedó con tramos nuevos. Los sin jornada no aparecen. */
  applied: AppliedDay[];
  dropped: number;
  clipped: number;
  /** Cuántos agente-días se dejaron intactos por no tener jornada: descanso o sin turno. */
  skipped: number;
}

/**
 * Lo mismo sobre una lista de agente-días: un agente, varios o la campaña entera son el mismo
 * recorrido, igual que la asignación de turnos (individual es un lote de uno).
 *
 * Los totales vienen sumados porque es lo que la pantalla tiene que poder decir en una línea:
 * cuántos tramos se perdieron al aplicar, no cuántos por cada agente.
 */
export function applyShiftToDays(
  days: readonly DayProgram[],
  options: ApplyShiftOptions,
): ApplyShiftToDaysResult {
  const applied: AppliedDay[] = [];
  let dropped = 0;
  let clipped = 0;
  let skipped = 0;

  for (const day of days) {
    const result = applyShiftToDay(day, options);
    if (result === null) {
      skipped += 1;
      continue;
    }

    applied.push({ day, segments: result.segments });
    dropped += result.dropped;
    clipped += result.clipped;
  }

  return { applied, dropped, clipped, skipped };
}

/** Un tramo mientras se lo calcula: en minutos desde la medianoche, que es donde se puede sumar. */
interface Span {
  start: number;
  end: number;
  content: ProgramCellContent;
}

interface SnapContext {
  windowStart: number;
  windowEnd: number;
  snapUp: (minutes: number) => number;
  snapDown: (minutes: number) => number;
}

/**
 * Los descansos del turno llevados a la rejilla, en orden y sin pisarse.
 *
 * Se redondean **hacia afuera** —inicio hacia atrás, fin hacia adelante— porque el descanso es
 * tiempo en el que el agente no atiende: recortarlo hacia adentro lo haría desaparecer de la grilla
 * (un break de 15 minutos en franjas de 30 no dejaría ninguna) y la cobertura contaría a alguien que
 * no está.
 *
 * Redondear hacia afuera puede hacer que dos descansos que el backend aceptó separados terminen
 * pisándose. Ahí el **anterior manda** y el siguiente arranca donde el otro termina: fusionarlos
 * perdería cuál era el almuerzo, que es lo que el agente necesita distinguir en su horario.
 */
function buildBreakWindows(
  breaks: readonly ShiftBreak[],
  statusIds: ShiftBreakStatusIds,
  { windowStart, windowEnd, snapUp, snapDown }: SnapContext,
): Span[] {
  const windows: Span[] = [];

  const sorted = [...breaks].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));

  for (const intraday of sorted) {
    const rawStart = minutesOf(intraday.start);
    const previousEnd = windows.at(-1)?.end ?? windowStart;
    const start = Math.max(previousEnd, snapDown(rawStart));
    const end = Math.min(windowEnd, snapUp(rawStart + intraday.duration_minutes));

    // Queda afuera de la jornada del día, o lo que sobró después del descanso anterior no llega a
    // una franja. El backend valida los descansos contra la jornada de **la plantilla**, y la del
    // día puede ser otra: un turno personalizado más corto que el de la biblioteca, por ejemplo.
    if (end <= start) continue;

    windows.push({ start, end, content: absenceOf(intraday.kind, statusIds) });
  }

  return windows;
}

function absenceOf(kind: ShiftBreakKind, statusIds: ShiftBreakStatusIds): ProgramCellContent {
  return { kind: "absence", status_id: kind === "lunch" ? statusIds.lunch : statusIds.break };
}

/** Lo que queda del tramo después de sacarle todos los descansos. Puede partirse en dos o más. */
function subtractAll(
  piece: { start: number; end: number },
  blockers: readonly Span[],
): { start: number; end: number }[] {
  let pieces = [piece];

  for (const blocker of blockers) {
    pieces = pieces.flatMap((it) => {
      if (blocker.end <= it.start || blocker.start >= it.end) return [it];

      const left = { start: it.start, end: Math.min(it.end, blocker.start) };
      const right = { start: Math.max(it.start, blocker.end), end: it.end };
      return [left, right].filter((part) => part.end > part.start);
    });
  }

  return pieces;
}

/**
 * Cuántos minutos del tramo caen debajo de alguno de esos descansos.
 *
 * Suma sin miedo a contar dos veces porque los descansos que le llegan no se pisan: los encadena
 * `buildBreakWindows`.
 */
function coveredMinutes(
  piece: { start: number; end: number },
  blockers: readonly Span[],
): number {
  return blockers.reduce((total, blocker) => {
    const start = Math.max(piece.start, blocker.start);
    const end = Math.min(piece.end, blocker.end);
    return end > start ? total + (end - start) : total;
  }, 0);
}

/** Si dos celdas llevan lo mismo: la misma actividad, o el mismo estado de ausencia. */
function sameContent(a: ProgramCellContent, b: ProgramCellContent): boolean {
  if (a.kind === "activity") return b.kind === "activity" && a.activity_id === b.activity_id;
  return b.kind === "absence" && a.status_id === b.status_id;
}

function toSegment({ start, end, content }: Span): ProgramSegment {
  return { start: timeOf(start), end: timeOf(end), content };
}
