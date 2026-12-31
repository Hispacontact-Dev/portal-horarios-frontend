# Módulo de operación (horarios de agentes)

Todo el producto nuevo de Planeación vive acá. Hoy están construidos el **modelo de datos**
(`types/`, T-004), la **capa que habla con el backend** (`api/`, T-005), la **capa de datos de
ejemplo** (`mocks/`, T-006), la **lógica derivada y el estado de la semana** (`engine/`, `store/`
y `hooks/`, T-007) los **permisos por rol** (`utils/permissions.ts`, T-008), la primera vista del producto, el
**horario del agente** (`pages/MiHorarioView.tsx`, T-008) y las **utilidades de fechas, horas y
franjas** (`engine/slots.ts`, `engine/week.ts`, `engine/time.ts` y `utils/format.ts`, T-010), la
**biblioteca de componentes compartidos** (`components/shared/`, T-011) y el **maestro de
agentes** (`pages/AgentesView.tsx` con `components/agents/`): la lista con sus filtros (T-013 y
T-014), el alta individual (T-015) y la edición con aviso de impacto (T-016). La **campaña activa**
es del módulo entero (`store/OpsCampaignProvider.tsx`, T-022), y el **catálogo de actividades**
(`pages/ActividadesView.tsx` con `components/activities/`, T-023 y T-024) se lee y se mantiene por
campaña.

El backend ya expone **las treinta y ocho rutas del módulo**: las etapas 1 a 6 del Anexo A más la
cobertura, entregadas entre el 2026-11-27 y el 2026-12-01. El contrato quedó acordado en
`../Portal-Horarios-Backend/backlog/ACUERDO-T005-CONTRATO-OPERACION.md`, que **cierra C-01, C-02 y
la granularidad de C-04**. `api/` envuelve treinta y dos de esas rutas; las seis que faltan son los
`PATCH …/disable` y `…/enable` de campañas, actividades y estados de ausencia, que todavía no tienen
quién los llame.

El backend tampoco llega vacío: `seed-ops-statuses` carga los siete estados de ausencia y
`seed-ops-demo`, dos campañas, ocho actividades, cinco plantillas, veinticuatro agentes y tres
semanas de turnos y descansos (acuerdo §7.6). Así que la grilla se puede construir contra datos
reales, y el mock es la alternativa para trabajar sin backend arriba y para las pruebas de carga.

Las sub-pestañas siguen mostrando el estado real de la llamada —qué se pidió y qué contestó— con
`OpsSectionPlaceholder`: lo que falta ahora no son los endpoints, son las vistas. Las excepciones
son **Mi horario**, la pantalla del agente (T-008), y **Agentes**, el maestro (T-013 a T-016):
las dos ya son producto y no muestran placeholder.

Las rutas son la única pieza que no puede vivir en esta carpeta: App Router las exige en
`src/app/(ops)/operacion/`. Esos `page.tsx` son cáscaras de una línea que importan la vista
desde `@ops/pages`.

## Mapa de carpetas

| Carpeta | Qué va | Qué NO va |
|---|---|---|
| `api/` | Wrappers de los endpoints del módulo | `fetch` suelto: todo pasa por `apiFetch` de `@/lib/api/client` |
| `components/` | Componentes del módulo (`layout/` es su chasis visual, `shared/` la biblioteca de T-011, y una carpeta por dominio para lo que solo usa su pantalla: `agents/`, `program/`) | Vistas de página completas → `pages/`; estado → `hooks/` |
| `engine/` | Lógica pura y derivada: franjas, semana, horas, cobertura por hora | Nada que toque React o `fetch`; el formato del texto → `utils/` |
| `hooks/` | Hooks del módulo, sobre `useAsyncResource` / `useAsyncAction` | Estado global |
| `mocks/` | Las fixtures y el mock de las rutas, detrás de `NEXT_PUBLIC_OPS_MOCKS` | Datos de ejemplo fuera de acá: ningún componente ni servicio los conoce |
| `pages/` | Vistas de página, una por sub-pestaña | `export default` de ruta (eso es de `src/app/`) |
| `store/` | Estado del módulo con `useReducer` y contexto: la caché de datos (T-007), el borrador de la grilla y la campaña activa (T-022) | Redux, Zustand, Jotai: **ninguna librería de estado** (AGENTS.md) |
| `theme/` | La paleta de actividades, el cálculo de contraste y el estilo de cada celda | Un hex escrito en cualquier otro lado del módulo |
| `types/` | Esquemas de `zod` + el tipo derivado de cada uno; reflejan el contrato del backend | Tipos moldeados para que la UI compile; un tipo declarado aparte de su esquema |
| `utils/` | Utilidades puras (rutas del módulo, matriz de permisos, feature flag, formato) | Lógica de cobertura → `engine/` |

## Interfaz pública: los barriles por capa

Desde afuera se importa **solo** el barril de la capa: `@ops/components`, `@ops/pages`,
`@ops/utils`, `@ops/types`, `@ops/api`, `@ops/hooks`, y los que falten llenar (`@ops/engine`,
`@ops/store`). Nombrar un archivo interno (`@ops/utils/sections`) es error de lint. Dentro del
módulo es al revés: se importa el archivo concreto por ruta relativa, no el barril de la propia
capa.

**No hay barril raíz (`@ops`) a propósito:** `src/middleware.ts` importa `isOpsRoute` del
módulo, y un índice raíz que reexportara componentes cliente arrastraría React al bundle del
middleware.

## Permisos por rol (T-008)

Quién ve y quién edita cada sub-pestaña. La fuente única es `utils/permissions.ts`, y de ahí salen
las tres consecuencias: el menú, el aterrizaje del middleware y el estado de acceso denegado.

| Sub-pestaña | Planeación | Líder | Agente | Gestión Humana / Junta |
|---|---|---|---|---|
| Agentes, Actividades, Campañas, Turnos, Descansos, Programación, Publicación | edita | consulta | — | — |
| Cobertura, Historial | consulta | consulta | — | — |
| Mi horario | — | — | consulta | — |

La matriz es de **pantallas**, y los guards del backend son de **endpoints**: no mapean uno a uno.
El `agente` lee `GET /programacion` y `GET /cobertura` —los consume su propia pantalla— sin que esas
dos sub-pestañas aparezcan en su menú: arrancan pidiendo `GET /campanas`, que a él le responde 403,
así que las vería rotas. Su `campaign_id` sale de la respuesta de `/mi-horario`.

Cobertura e Historial son de solo lectura **también para Planeación**: no tienen endpoint de
escritura, así que `canWriteOpsSection` devuelve `false` para todos. Gestión Humana y Junta
Directiva no tienen ninguna sub-pestaña: su producto es el portal de Junta, y el middleware los
devuelve ahí.

### Las tres piezas

| Pieza | Dónde | Qué hace |
|---|---|---|
| La matriz | `utils/permissions.ts` | Código puro, sin React: `canReadOpsSection`, `canWriteOpsSection` y `opsSectionsForRole`. Sin React porque también la consume `src/middleware.ts`, que no puede usar hooks |
| El hook | `hooks/useOpsPermissions.ts` | La lee con el rol de la sesión (`useAuth`). Sin sesión, todo `false`: en el hueco antes de que la cookie se hidrate no se muestra nada que después haya que esconder |
| El guard | `components/layout/OpsSectionAccess.tsx` | Va dentro del layout envolviendo `{children}`, con el menú por fuera: cubre las diez sub-pestañas y las que vengan sin tocar ningún `page.tsx` |

Una sub-pestaña nueva se escribe en `OPS_SECTIONS` **y** en la fila de cada rol que la tenga. La
matriz no deriva "el Líder lee todo" a propósito: si lo derivara, cada sección nueva se le abriría
sola — y la del Agente no es suya.

`mi-horario` y `campanas` quedan fuera de la sonda, y no porque falte contrato —las dos rutas
existen y están envueltas— sino porque **no tienen placeholder que sondear**: nacieron con vista
propia (`pages/MiHorarioView.tsx`, solo lectura, y `pages/CampanasView.tsx`, T-028). De ahí el tipo
`ProbeableSectionKey`, que las excluye y mantiene exhaustivos los mapas por sección de la sonda y
del auto-chequeo. Los chequeos de `/campanas` no se pierden por eso: viven con los de `actividades`,
que es de donde cuelga el catálogo.

`agentes` **sigue dentro del tipo aunque ya tenga vista** (T-013), y es una decisión, no un olvido:
`ProbeableSectionKey` gobierna también `CHECKS_BY_SECTION` de `mocks/selfcheck.ts`, donde los
chequeos de `/agentes` cubren el `POST`, el `PUT` que inactiva y la carga masiva que van a consumir
T-015 a T-021. Sacar la clave obligaría a borrarlos. Las dos entradas quedan inertes mientras la
ruta no monte el placeholder; se limpian cuando el auto-chequeo del mock tenga dónde correr sin él.

### Nada de esto es seguridad

La cookie de sesión es legible y editable por JavaScript (es como se arma el header
`Authorization`), así que la matriz es conveniencia de UX. Lo que de verdad corta es el **403** de
`require_ops_read` / `require_ops_write`, y la visibilidad de una semana sin publicar la valida el
servicio del backend, nunca el cliente (acuerdo §7.3).

El backend entregó su parte con T-008, y **la lectura no quedó en un guard sino en tres**
(`../Portal-Horarios-Backend/src/api/deps.py`):

| Guard | Roles | Rutas |
|---|---|---|
| `require_ops_read` | `planeacion`, `lider` | `/agentes`, `/turnos`, `/descansos`, `/semanas`, `/historial`, `/notificaciones` |
| `require_ops_schedule_read` | `planeacion`, `lider`, `agente` | `GET /programacion`, `GET /cobertura`, `GET /mi-horario`, `GET /campanas/{id}/actividades`, `GET /estados-programacion` |
| `require_ops_write` | `planeacion` | escrituras, sin cambios |

Partirlo así fue decisión del backend y es la correcta: abrir `require_ops_read` al `agente` le
habría dado las ~20 rutas de lectura del módulo, incluido el maestro de `/agentes` con el `user_id`
de todos. Con esto, un agente que pide la programación de una campaña que no es la suya recibe 403.

El guard de visibilidad (`_DRAFT_VIEWER_ROLE`, acuerdo §7.3) ya está vivo: una semana en
construcción pedida por `lider` o `agente` responde **403**, no 404. Y el rol `agente` ya se acepta
en `POST /users`, en `PUT /users/{id}/rol`, en el seed y en el CLI, lo que **cierra C-06**.

#### `GET /mi-horario?semana=<lunes>`

Devuelve el mismo `WeekProgramOut` de `GET /programacion` con **una sola fila** en `agents`, así que
`api/program.ts` reusa `weekProgramSchema` y no hay tipo nuevo. Dos rarezas que están en el
contrato, no en el código: `semana` va **en español** —única excepción al §1 del acuerdo, que pide
params en `snake_case` inglés— y no recibe `campaign_id` ni `agent_id`, porque los dos salen del
token vía `agent.user_id`.

| Status | Qué significa | Quién lo resuelve |
|---|---|---|
| 200 | La semana publicada del agente del token | — |
| 403 | La semana existe pero está en construcción | Planeación, publicándola |
| 404 | La cuenta no está vinculada a ningún agente (`agent.user_id`) | Planeación, con `PUT /agentes/{id}` |
| 409 | La cuenta está vinculada a más de un agente activo | Planeación, corrigiendo el vínculo |
| 422 | `semana` no cae lunes | El cliente; no debería pasar |

Los tres errores de negocio llegan a pantalla con el copy de `getMySchedule`, no con el `detail`
crudo: el `detail` del backend está escrito para Planeación, y acá quien lee es la única persona del
módulo que no puede resolver nada por su cuenta.

**Las dos lecturas de catálogo ya se movieron** a `require_ops_schedule_read` (pedido de T-009, ya
entregado): sin eso el horario del agente se veía con ids en vez de nombres de actividad, que es el
caso que `segmentLabel` todavía tolera en `pages/MiHorarioView.tsx` por si una de las dos peticiones
falla.

Quedó **sin acotar a la campaña propia**, y fue decisión del backend: un agente puede listar las
actividades de otra campaña. Son datos de referencia —nombre, color, `counts_for_coverage`— sin
información de personas, y acotarlo exigía sacar `check_campaign_scope` de `ops_program_service`
para no cerrar un ciclo de imports. La restricción por campaña sigue intacta donde importa, que es
`GET /programacion` y `GET /mi-horario`.

## La campaña activa (T-022)

El módulo entero trabaja sobre una campaña, así que se elige **una vez** en la cabecera y no una vez
por pantalla. Antes cada vista tenía la suya —Agentes la leía de la URL, Programación la guardaba en
un `useState` local—, y cambiarla en una no significaba nada en la otra.

| Pieza | Dónde | Qué hace |
|---|---|---|
| El proveedor | `store/OpsCampaignProvider.tsx` | Lee `?campana`, la resuelve contra el catálogo y la expone con `useOpsCampaign()`. Montado en el layout, envolviendo las sub-pestañas |
| El selector | `components/layout/OpsCampaignSelector.tsx` | El combo que `OpsPageHeader` pone al lado del título, con los estados reales del catálogo (carga, error con reintento, sin campañas). No decide nada |
| El alcance | `utils/sections.ts` | `sectionUsesCampaign` y `opsSectionOfPath`: qué sub-pestaña trabaja sobre una campaña |

Tres cosas que se decidieron acá:

- **La URL es la única persistencia.** Lo único que este frontend guarda por su cuenta es la sesión
  (AGENTS.md) y el backend no expone preferencias de usuario, así que "persistir la elección por
  usuario" se cumple con `?campana=<id>`: recargar la conserva y el enlace es compartible. Recordarla
  entre visitas, sin query en la URL, queda pendiente de un endpoint que no existe.
- **Al cambiar de campaña se sueltan los filtros dependientes.** Hoy es uno: la actividad pertenece a
  una campaña, así que la elegida no existe en la siguiente. La lista vive en el proveedor
  (`CAMPAIGN_DEPENDENT_PARAMS`) para que una sub-pestaña nueva no tenga que acordarse de limpiar.
- **`mi-horario` queda afuera**, y con él el rol `agente`: el portal del agente no elige campaña —la
  suya sale de `/mi-horario`— y `GET /campanas` le contesta 403, así que ahí ni se pide el catálogo
  ni se muestra el selector.

## El catálogo de actividades (T-023 y T-024)

La actividad es el concepto único del producto, y su catálogo cuelga de la campaña: no hay actividad
sin campaña, y el nombre es único **dentro** de ella.

| Pieza | Dónde | Qué hace |
|---|---|---|
| La vista | `pages/ActividadesView.tsx` | Orquesta: campaña activa, catálogo, maestro para el conteo, y los dos modales |
| Las reglas | `utils/activityForm.ts` | Qué está completo, qué nombre choca y qué cambió. Sin React ni red |
| El envío | `hooks/useActivityForm.ts` | Estado del formulario sobre `useAsyncAction`, y de qué campo cuelga cada error del servidor |
| Retirarla | `hooks/useActivityStatusToggle.ts` + `components/activities/ActivityStatusConfirmation.tsx` | `PATCH …/disable` y `…/enable`, con su confirmación |

Cuatro cosas que se decidieron acá:

- **El estado no es un campo del formulario.** `ActivityUpdate` no admite `is_enabled` a propósito, así
  que retirar una actividad va por `PATCH …/disable` y es una acción propia de la fila. Nace activa.
- **Deshabilitar no limpia nada.** El backend solo da vuelta la bandera
  (`ops_catalog_service._set_enabled`): las celdas ya programadas siguen en pie y los agentes la
  conservan en `allowed_activity_ids`. La confirmación lo dice con todas las letras, porque es lo que
  no se ve desde esta pantalla.
- **El nombre repetido se avisa dos veces.** En el cliente contra el catálogo cargado y con el 409 del
  servidor, que es el que gana cuando el catálogo de la pestaña quedó viejo. La comparación del cliente
  es `trim().toLocaleLowerCase("es")`, que es la collation del índice de Mongo
  (`{"locale": "es", "strength": 2}`): insensible a mayúsculas y **sensible a tildes**, así que
  "Ventas" y "ventas" chocan y "Ventás" no. `normalizeSearchText` no sirve acá —quita las tildes— y
  usarla bloquearía altas que el backend acepta.
- **La vista previa es la celda, no una muestra de color.** Usa el mismo `ActivityChip` con el mismo
  `opsCellVisual` que la grilla y la leyenda, así que lo que se ve antes de guardar es exactamente lo
  que se va a ver al programar, con el color de texto que la capa de contraste calcula.

La campaña no se puede cambiar, ni al editar: `activityUpdateSchema` excluye `campaign_id` porque
mover una actividad dejaría huérfanas las celdas ya programadas con ella. El selector de color con
validaciones de contraste es T-025.

El **orden** configurable es T-026 y ya está: `sort_order` llega en `activitySchema`, el `GET` del
catálogo sale ordenado por él —desempatando por nombre— y cambiarlo es una operación propia,
`reorderActivities` contra `PATCH /campanas/{id}/actividades/orden`, que manda **todas** las
actividades de la campaña en el orden deseado y recibe el catálogo completo ya reordenado. El
movimiento se pinta antes de que conteste el backend y vuelve atrás si el guardado falla
(`useActivityReorder`). Reordenar se apaga cuando hay filtros puestos: la vista recortada no describe
un orden completo y el backend contesta 422 a una lista que no cubre el catálogo entero.

Dos consumidores del orden siguen pendientes: la paleta de la grilla (T-057) y las filas de la tabla
de cobertura (T-073). `engine/coverage.ts` filtra por `counts_for_coverage` pero no ordena por
`sort_order`, así que el "Hecho cuando" de T-026 —"el orden elegido se respeta en la cobertura"— no se
puede verificar hasta que esa tabla exista.

## Franjas horarias de la campaña (T-028)

El rango operativo y el tamaño de franja son **dato de la campaña**, no constantes del módulo:
`engine/slots.ts` ya recibía los tres valores y nunca asumió 07:00–20:30 ni 30 minutos. Lo que
faltaba era por dónde cambiarlos, y es la sub-pestaña **Campañas** (`pages/CampanasView.tsx`), que
configura la campaña activa del selector y no una que se elija ahí.

| Pieza | Dónde | Qué hace |
|---|---|---|
| Las reglas | `utils/campaignSlotsForm.ts` | Qué rango e intervalo son válidos, cuántas franjas quedan y qué arrastra el cambio. Código puro |
| El pegamento | `hooks/useCampaignSlotsForm.ts` | Estado del formulario sobre `useAsyncAction` y el paso de confirmación |
| El formulario | `components/campaigns/CampaignSlotsForm.tsx` | Apertura, cierre e intervalo. Se monta solo con permiso de escritura |
| El aviso | `components/campaigns/CampaignSlotsConfirmation.tsx` | Qué deja de encajar en la grilla nueva. Reemplaza al formulario en el mismo panel |

La escritura ya existía: `PUT /campanas/{id}` acepta los tres campos y valida la apertura contra el
cierre con un 422 (`ops_catalog_service.update_campaign`). El mock replica esa validación con el
mensaje exacto, y **solo en la edición**: `POST /campanas` no la hace en el backend, así que el alta
del mock tampoco.

Tres cosas que esta pantalla decide y conviene no volver a discutir:

- **El intervalo se ofrece cerrado a 15, 30 o 60 minutos** (desglose de T-028), más estricto que el
  contrato. Si la campaña guardada tiene otro valor, se agrega como opción para no cambiarlo en
  silencio. C-10 queda anotada, no cerrada.
- **El aviso no dice cuántas semanas hay programadas ni cuáles**, porque no hay endpoint que las
  liste: `GET /semanas` y `GET /programacion` exigen un lunes concreto. Lo que afirma es la
  consecuencia, que sí es verificable: el backend valida los tramos al **guardar** y no al leer
  (`_check_segment_ranges`), así que un tramo fuera de la grilla se sigue devolviendo y hace fallar
  con 422 el próximo guardado de ese día.
- **Ampliar el rango también puede desalinear.** La alineación se mide desde la apertura, así que
  mover 07:00 a 06:45 con franjas de 30 deja fuera de la grilla todo lo que empezaba en punto.
  `campaignSlotsImpact` lo deriva de la misma cuenta que hace el backend.

Guardar cambia las columnas de la grilla de Programación (T-051): salen del horario y el intervalo
que devuelve `GET /programacion`, y al guardar se tiran las semanas en caché de esa campaña. Lo
programado que deja de calzar no se reacomoda: su fila se marca con «No calza» (`fitsSlots`).

## Modelo de datos (`types/`)

**El esquema es la fuente de verdad y el tipo se deriva** con `z.infer`. Un archivo por dominio, y
desde afuera solo el barril `@ops/types` (118 símbolos: 59 esquemas y sus 59 tipos). Si alguna vez
hay que declarar un tipo a mano al lado de su esquema, son dos definiciones del mismo contrato y se
van a desincronizar: no se hace.

`zod` es la única dependencia de producción que agrega el módulo (constitución §1 exige
justificarla, y la justificación está en el PR de T-004). Valida en las dos fronteras que el portal
de Junta no tiene: el cargue masivo de agentes y la grilla, donde una celda mal formada corrompe la
cobertura.

### La celda: una unión discriminada

Una franja solo puede tener dos cosas, y van discriminadas por `kind`:

```ts
{ kind: "activity", activity_id }   // suma en la cobertura
{ kind: "absence",  status_id }     // no suma nunca (brief §9)
```

El discriminante no es decoración: obliga al motor de cobertura a mirar `kind` antes de leer el id,
así que no puede contar una ausencia como si fuera trabajo. `ProgramCell.content` además admite
`null`, que es **una franja fuera del turno** — no es una ausencia, ahí no hay jornada que cubrir.

### Dos representaciones de la programación

| | Qué es | Quién la usa |
|---|---|---|
| `ProgramSegment` | `start` → `end` con un contenido | Lo que viaja al backend y lo que se edita |
| `ProgramCell` | una por franja | Lo que pinta la grilla |

La conversión entre las dos es lógica pura y vive en `engine/`.

### Lo que NO se almacena

Todo lo derivable se calcula en `engine/`, nunca se guarda: la **duración** de la jornada (sale de
`start`/`end`), las **horas del día** y el **acumulado semanal** (salen de los segmentos) y la
**cobertura** (sale de `WeekProgram`). Guardar un derivado al lado de su origen son dos fuentes de
verdad que terminan contradiciéndose.

Las filas de la grilla (`programGridRows`) sí se recuerdan en memoria, por la referencia del agente:
`applyDraft` conserva la de todo agente que no cambió, y así editar un día vuelve a pintar las filas de
ese agente y no las de toda la campaña (T-053). Quien arme una semana nueva a partir de otra tiene que
respetarlo: copiar los agentes que no cambian vuelve a pintar todo.

La grilla además dibuja **solo las filas que se ven** (`useRowWindow`, T-055), así que todas miden lo
mismo y una fila fuera de la vista no está en el documento: para llegar a ella se usa su índice, nunca
un `querySelector`. El presupuesto es que editar tarde **menos de 100 ms** con 200 agentes y la semana
entera (`NEXT_PUBLIC_OPS_MOCKS_AGENTS=200`, «Toda la semana», build de producción).

### Primitivos propios, a propósito

`Weekday`, `TimeRange` y las horas se redeclaran en `primitives.ts` en vez de reutilizar
`@/types/schedule`: la frontera solo admite `@/types/session`, y T-001 §2.2 reserva `Schedule` y
`Employee` al portal de Junta. Los formatos sí se copian literal del backend — `"YYYY-MM-DD"` y
`"HH:MM"` con el regex de `TIME_PATTERN` — porque son el contrato.

### Decisiones abiertas marcadas en el código

Con el acuerdo del 2026-11-27 estos tipos dejaron de ser una propuesta: **C-01 y C-02 están
cerradas** y el contrato es el vigente. Las demás decisiones siguen anotadas donde afectan:

| | Dónde | Qué se asumió provisionalmente |
|---|---|---|
| C-01 | `program.ts` | **Cerrada.** La escritura es por agente-día en lote, con `expected_updated_at` y 409 |
| C-04 | `history.ts` | **Granularidad cerrada:** la entidad más fina es `day_program`, no la celda. El tamaño de página sigue abierto y no bloquea (ninguna lista del backend pagina) |
| C-05 | `absenceStatus.ts`, `theme/palette.ts` | El módulo declara su propio estado de ausencia y no importa `@/types/status`. **T-009 asume que no lleva color:** los estados van todos en un neutro único y lo que distingue a uno de otro es el nombre |
| C-07 | `publication.ts` | Se publica por campaña+semana. Despublicar **no** se modela |
| C-10 | `campaign.ts`, `campaignSlotsForm.ts` | El rango operativo y `slot_minutes` son dato de la campaña. **El contrato sigue sin cerrar qué valores admite** —`slotMinutesSchema` y el backend aceptan cualquier entero positivo—; lo que T-028 cierra es qué ofrece el formulario: 15, 30 o 60 |
| C-12 | `agent.ts` | Las columnas del cargue masivo son los campos de alta; cada fila lleva `row_number` |
| C-13 | `notification.ts` | **Acotada:** el evento es uno —publicar una semana avisa a los demás usuarios de planeación— y el canal es la bandeja del portal. Sin definir si hace falta otro canal |
| C-14 | `agent.ts` | Está `weekly_contracted_hours`; la alerta de desvío no se asume |

## Color y estilos de celda (`theme/`, T-009)

El color de una actividad es **dato de negocio**: lo configura Planeación por campaña y llega en
`activity.color`. Es la única excepción sancionada al hex en componentes (T-001 §2.3), y tiene una
consecuencia que no es obvia: si el fondo de la celda lo elige otra persona, el color del texto no
se puede fijar de antemano, hay que calcularlo. De eso se ocupa esta capa.

Tres archivos, ninguno con React:

| Archivo | Qué |
|---|---|
| `contrast.ts` | La fórmula de WCAG 2.1 y `textOn(fondo)`, que elige tinta o papel —el que gane el ratio—, más `darken` para el borde |
| `palette.ts` | La paleta sugerida, los neutros de celda y `activityColorOf`, que garantiza un color pintable |
| `cell.ts` | `opsCellVisual`, el estilo de cada celda |

**Acá viven los hex del módulo, y no hay otros.** Ningún componente del módulo escribe un color a
mano: o sale de la rampa del tema por `var(--…)`, o sale de esta capa. `theme/` no tiene consumidor
fuera del módulo, así que no se exporta en ningún barril público.

`hexColorSchema` (`types/primitives.ts`) no es una excepción: no guarda ningún color, valida el
**formato** del que llega del backend, y es más estricto que `contrast.ts` a propósito. Al escribir
se acepta solo `#RRGGBB`, que es lo que el backend acepta; al pintar se acepta también `#RGB`,
porque ahí el trabajo es mostrar lo que ya está guardado, no juzgarlo.

Está escrito acá, y no reusado, porque `@/lib/utils/scheduleStatus` —donde vive `statusVisualProps`,
el equivalente del portal de Junta— está prohibido por la frontera (T-003). La forma es la misma a
propósito: `{ className, style }`, y **solo color, nunca geometría**. El tamaño lo pone quien la usa,
porque la celda de la grilla, el tramo del horario del agente y la muestra de la leyenda miden
distinto y se pintan igual.

### Los seis estilos

Cuatro contenidos y dos modificadores, que se componen con cualquiera de ellos y entre sí:

| Celda | `kind` | Fondo | Texto |
|---|---|---|---|
| Sin programar, dentro del turno | `empty` | `#e4f5e7` | `--neutral-700` |
| Fuera del turno (`content === null`) | `blocked` | `#f1f1f2` + rayas a 45° | `--neutral-700` |
| Con actividad | `activity` | `activity.color` | calculado |
| Con estado de ausencia | `absence` | `#e3e3e5` | calculado |
| Seleccionada | modificador | el que tenga | el que tenga |
| Con conflicto | modificador | el que tenga | el que tenga |

`empty` y `blocked` **no son lo mismo**, y la diferencia es de negocio: en la primera hay jornada que
cubrir y falta asignarla, en la segunda el agente no tiene turno en esa franja y no hay nada que
cubrir. Distinguirlas necesita `DayProgram.shift`, que el backend ya devuelve en `GET /programacion`
—por eso el campo dejó de tener `.default(null)` en `types/program.ts`—, así que lo que falta para
que la diferencia se vea no es el dato sino la grilla.

La **selección** va hacia adentro (`outline-offset` negativo): en una grilla de franjas de 30 minutos
un borde que crece hacia afuera se come la celda vecina y mueve la fila.

El **conflicto** es un anillo interior en `currentColor`, o sea el color de texto que `textOn` ya
calculó para ese fondo. Es la única marca que se garantiza legible sobre un color configurable: un
morado fijo se perdería sobre una actividad azul oscura. Con dos límites declarados:

1. El color solo no alcanza como indicador (WCAG 1.4.1). Quien use la celda tiene que sumarle texto:
   la grilla le pone un "!" y el motivo en el `title`.
2. **Qué cuenta como conflicto no lo decide esta capa**, sino `utils/cellConflict.ts` (T-054): algo
   puesto fuera del turno, una actividad que el agente ya no tiene habilitada o algo retirado del
   catálogo. Los días que ya pasaron no se marcan.

### La paleta, y por qué dos tonos no son los del backend

`ACTIVITY_PALETTE` es una **sugerencia**, para cuando se construya la configuración de actividades
por campaña: lo que se pinta es siempre el color que devuelve el backend, no este. Son los cinco
tonos de la herramienta actual, cada uno elegido para que el texto que le calcula `textOn` llegue a
4.5:1, el umbral AA de WCAG 2.1 para texto normal:

| Tono | Hex | Texto | Ratio | |
|---|---|---|---|---|
| Naranja | `#f59e0b` | tinta | 7.70:1 | el que siembra el backend |
| Rojo | `#b91c1c` | papel | 5.78:1 | **corrido** desde `#ef4444` (4.40:1) |
| Azul | `#2563eb` | papel | 4.62:1 | el que siembra el backend |
| Morado | `#9333ea` | papel | 4.81:1 | **corrido** desde `#a855f7` (4.18:1) |
| Verde claro | `#22c55e` | tinta | 7.26:1 | el que siembra el backend |

Entre los dos umbrales hay una **franja ciega**: un color de mitad de rampa no llega a 4.5:1 ni con
tinta ni con papel, y dos de los cinco tonos que siembra `ops_seed_service.py` caen justo ahí. La
paleta los corre al tono vecino que sí pasa.

La paleta no es un candado. `textOn` elige el mejor de los dos textos para **cualquier** color, así
que una actividad configurada con un color de la franja ciega se pinta igual, con el texto más
legible de los dos, por debajo de AA. El formato ya está validado en las dos puntas —`#RRGGBB` en
`hexColorSchema` y en el backend—, pero el formato no es el contraste: un color de la franja ciega
pasa el regex. El aviso va en el selector de color del catálogo de actividades, que no existe
todavía, y `ACTIVITY_PALETTE` es lo que va a ofrecer ahí.

### El respaldo neutro

`activityColorOf` devuelve `NEUTRAL_CELL_BG` en tres casos distintos con el mismo final: la actividad
trae `color: ""` —un documento guardado antes de que el backend validara el formato, que la lectura
sigue tolerando a propósito—, trae algo que no es un hex, o **no se pudo resolver contra el
catálogo**. El tercero no es hipotético aunque el 403 del agente ya no exista: el horario llega por
una petición y los catálogos por otras dos, y esas dos pueden estar cargando o fallar solas. La
celda se pinta igual: lo que se pierde es el color, no la programación.

### Dónde se ve

| Pantalla | Qué usa |
|---|---|
| `components/program/ProgramGrid.tsx` y `ProgramPalette.tsx`, en `/operacion/programacion` | Las celdas y su paleta, que es a la vez la leyenda, con el catálogo real de la campaña |
| `pages/MiHorarioView.tsx`, en `/operacion/mi-horario` | `activity` y `absence`, con el tamaño de una barra de fila |

La grilla necesita la leyenda a la vista: el color de una actividad lo configura cada campaña y no hay
forma de deducirlo mirando la celda. `ACTIVITY_PALETTE`, en cambio, **todavía no tiene consumidor en pantalla**: su lugar es el
selector de color del catálogo de actividades, que no está construido.

## Capa de datos (`api/`)

El contrato que consume está escrito en `backlog/ANEXO-A-T005-CONTRATO-API.md` y **está acordado**
(cierra **C-02**). Las once filas de la tabla tienen backend real: no queda ninguna ruta del módulo
contestando 404 por no existir.

Un archivo por recurso, con funciones sueltas tipadas, igual que `src/lib/api/` del portal de Junta:

| Recurso | Archivo | Rutas |
|---|---|---|
| Campañas | `campaigns.ts` | `/campanas` |
| Actividades | `activities.ts` | `/campanas/{id}/actividades` |
| Estados de ausencia | `absenceStatuses.ts` | `/estados-programacion` |
| Agentes | `agents.ts` | `/agentes`, `/agentes/carga-masiva` |
| Turnos | `shifts.ts` | `/turnos`, `/turnos/{id}/disable` y `/enable`, `/asignaciones-turno` y `/quitar` |
| Descansos | `rests.ts` | `/descansos` (GET, POST, PUT y DELETE), `/descansos/mover` |
| Programación | `program.ts` | `/programacion`, `/programacion/guardar` |
| Publicación | `publications.ts` | `/semanas`, `/semanas/publicar`, `/semanas/copiar` |
| Cobertura | `coverage.ts` | `/cobertura` |
| Historial | `history.ts` | `/historial` |
| Notificaciones | `notifications.ts` | `/notificaciones` |

### Los cuatro agregados que el acuerdo dejó pedidos, y cómo quedaron

Los cuatro están. Se anotan porque cada uno cerró una decisión, no solo una función:

1. **`deleteRest`** (`DELETE /descansos?agent_id=&date=`, 204 sin cuerpo) quita un descanso. Moverlo
   de día es `moveRest` (`POST /descansos/mover`, T-045): una sola transacción que conserva el estado
   y deja un único movimiento en el historial.
2. **`disableShiftTemplate` / `enableShiftTemplate`** (`PATCH /turnos/{id}/disable` y `/enable`,
   sin cuerpo, devolviendo la entidad) cierran **C-11**. Pedir el estado que la plantilla ya tiene
   no es error y no mueve `updated_at`.
3. **`ops_shift_template`** en `opsEntityTypeSchema` (`types/history.ts`), con prefijo: sin él, el
   historial de una plantilla del módulo no pasaba la validación de `zod`, porque el backend emite
   ese valor y el enum declaraba `shift_template`, que es el del portal de Junta Directiva.
4. **El turno asignado** viaja dentro de cada día de la grilla como `shift: {start,end} | null`
   (`types/program.ts`), sin ruta aparte: `null` es el día sin turno **o de descanso**, y es lo que
   decide qué franja queda fuera de la jornada (`ProgramCell.content = null`). Asignar un descanso
   no borra la asignación de turno; la anula la lectura, no la escritura (acuerdo §6.4).

### Todo sale por `opsFetch`

`client.ts`, `normalize.ts` y `query.ts` son internos y **no** se reexportan: son el cómo, no el
qué. `opsFetch(path, schema, init)` es la única puerta, y envuelve a `apiFetch` del chasis para
agregarle las tres cosas que el portal de Junta no necesita:

1. **Valida la respuesta** con el esquema de T-004. `apiFetch` hace `JSON.parse(text) as T`, un cast
   ciego: sin validar, un campo que el backend cambie aparece como un error al pintar la grilla, muy
   lejos de su causa.
2. **Normaliza horas y fechas** antes de validar (`normalize.ts`): recorta `"07:00:00"` a `"07:00"`
   por la forma del valor, y la hora de un datetime solo en las claves que el contrato declara como
   fecha. Es una red de seguridad; el formato que se le pide al backend sigue siendo el del Anexo A.
3. **Traduce el error** para que la persona lea algo útil (ver abajo).

Los filtros se serializan con `buildQuery`, que omite `null` y `undefined` — así es como los tipos
de T-004 dicen "sin filtro", y un `?campaign_id=null` el backend lo recibiría como el string
`"null"`.

### Errores

El chasis ya clasifica por status y escribe el copy en español (`@/lib/api/errors`), y **no se
toca** (está fuera de la lista de excepciones de T-001 §1.2). La capa le agrega dos cosas por
encima:

- **`errorCopy` por status**, para los casos donde el copy genérico no alcanza. Hoy hay tres: el 409
  de concurrencia de la grilla ("Este día fue modificado por otra persona…"), el 409 de nombre
  duplicado en los catálogos y el 409 de semana ya publicada.
- **El `detail` de FastAPI.** `classifyError` lee `body.message`, pero el backend usa
  `HTTPException` y devuelve `{"detail": …}`; en un 422 de Pydantic, además, `detail` es un array.
  `opsFetch` lo levanta y lo aplana a una línea, pero **solo si el backend no mandó `message`**: si
  lo mandó, es más específico y gana él.

`OpsContractError` (status 422, con `issues`) es lo que se lanza cuando algo no cumple el contrato,
en cualquiera de las dos direcciones: la respuesta que llegó, o el payload que se iba a enviar. Usa
422 porque `ClassifiedErrorKind` es un tipo cerrado del chasis y 422 es el único status cuyo copy
`classifyError` toma de `body.message`: así el mensaje llega hasta `ErrorState` sin tocar nada de
`lib/`.

**Qué se valida antes de enviar** (`parseOpsPayload`): solo las dos fronteras que justificaron
`zod`, el cargue masivo de agentes y el guardado de la grilla. Lo que viene de un formulario no se
valida acá — el formulario puede señalar el campo incompleto en su sitio, y adelantarse desde la
capa de red convierte un error de campo en un error de pantalla.

## Capa de datos de ejemplo (`mocks/`)

T-006. Sirve el módulo entero **sin backend arriba**: las mismas rutas, el mismo contrato y las
mismas reglas de negocio, resueltas en memoria. Es la excepción que `docs/constitution.md` §5
admite —"fixtures explícitamente marcadas como tales"— y lo que las marca en tiempo de ejecución es
la variable de entorno: fuera de esta carpeta no hay un solo dato inventado.

### Cómo se enciende

| Variable | Por omisión | Qué hace |
|---|---|---|
| `NEXT_PUBLIC_OPS_MOCKS` | apagada | `true` desvía al mock. Necesita `NEXT_PUBLIC_OPS_ENABLED=true`: sin él el layout del módulo responde 404 antes de que ninguna pantalla pida un dato |
| `NEXT_PUBLIC_OPS_MOCKS_LATENCY` | `150` (ms) | Retardo de cada respuesta. No es cero a propósito: sin retardo los estados de carga se resuelven en el mismo frame y no hay forma de ver un spinner ni de comprobar que `useAsyncResource` cancela lo que quedó en vuelo. `0` las resuelve en el acto |
| `NEXT_PUBLIC_OPS_MOCKS_AGENTS` | `24` | Agentes sembrados. **Es la prueba de carga**: la grilla son agentes por franjas, así que el costo crece con este número (probar con `200`) |

El desvío vive en `opsFetch` (`api/client.ts`) y entra **dentro** del mismo `try`, así que el
`errorCopy` del servicio y el `detail` del cuerpo se aplican igual que en el camino real: un 409
mockeado se lee en pantalla con el texto del 409 del backend. `mocks/resolve` se carga con un
import dinámico, así que con el flag apagado el chunk de las fixtures no se pide nunca. Ningún
componente, hook ni servicio sabe que el mock existe: eso es "cambiar de mock a real sin tocar
componentes".

### Mapa de la carpeta

| Archivo | Qué hace |
|---|---|
| `http.ts` | Transporte y nada de dominio: `route`, el retardo que respeta la cancelación, `mockError` (cuerpo `{ detail }`, como FastAPI) y `mockValidationError` (el 422 de Pydantic, con `detail` como array) |
| `resolve.ts` | La tabla de rutas y la única puerta. Gana la primera que coincide, y una ruta sin mock es un 404 que lo dice |
| `store.ts` | El estado mutable en memoria, sembrado la primera vez que alguien lo pide. También los helpers de escritura: `assertUniqueName` (409), `findOr404`, `requireUsableCampaign` (422) y `recordHistory` |
| `seed/` | Las fixtures fijas, una por recurso |
| `generators/` | `week.ts` arma la programación de las semanas; `random.ts` es un LCG determinista con semilla por celda (FNV-1a) |
| `handlers/` | Un archivo por recurso, con las reglas del contrato |
| `selfcheck.ts` | El auto-chequeo (ver abajo) |

### Qué hay sembrado

Dos campañas, once actividades (ocho en Soporte, tres en Ventas), siete estados de ausencia, cinco
plantillas de turno, veinticuatro agentes, catorce entradas de historial y seis notificaciones.

Las variantes están puestas a propósito, porque son los casos que la pantalla tiene que saber
pintar: tres agentes inactivos, un estado de ausencia deshabilitado (`st_otro`), actividades que
**no** suman en la cobertura (`counts_for_coverage: false`), `allowed_activity_ids` distinto por
agente —para que la grilla tenga a quién negarle una actividad— y horas contratadas distintas.

Las tres semanas son **relativas a hoy**, no fechas fijas: se calculan sobre el lunes de la semana
en curso, así que `server_today` sigue cayendo en la semana del medio mañana.

| Semana | Estado | Programación |
|---|---|---|
| La anterior | publicada | completa — es la grilla de solo lectura |
| La en curso | borrador | completa |
| La próxima | borrador | casi vacía — el estado vacío y la grilla a medio programar |

El store **vive en memoria y se reinicia al recargar la página**: no hay `localStorage` ni nada
equivalente, porque lo único que el frontend persiste por su cuenta es la sesión (AGENTS.md). El
único requisito es que una escritura se vea en la lectura siguiente; sin eso, "con el flag activo
el módulo funciona completo" sería falso.

### El auto-chequeo

Sesenta filas repartidas en las ocho sub-pestañas (`OpsMockSelfCheck`). Existe porque el
módulo todavía no tiene pantallas: es la única forma de ver si una ruta mockeada contesta lo que el
contrato pide. Cada fila llama a **la función de servicio de verdad**, no al mock por abajo, así que
pasa por `opsFetch`, por `normalizeOpsPayload` y por el esquema de T-004.

No se conforman con que la llamada devuelva algo: el filtro comprueba que **recortó**, la grilla
verifica que ningún tramo esté desalineado ni tenga una actividad ajena al agente, el guardado
relee la semana, publicar relee la grilla y quitar un descanso relee la semana. El store se
reinicia antes de correr, porque las filas incluyen altas y un chequeo que no da el mismo resultado
dos veces no verifica nada.

Es andamiaje: se va junto con `OpsSectionPlaceholder` y `useOpsSectionProbe` cuando cada
sub-pestaña tenga su vista.

### Lo que el mock no promete

Cuatro divergencias conocidas, anotadas para que nadie las descubra contra el backend:

1. **No modela el 403 de visibilidad** (semana sin publicar pedida por un rol que no es planeación,
   acuerdo §7.3): acá siempre se responde como planeación. Desde T-008 el frontend ya distingue los
   roles, así que con el mock encendido se verifica la **matriz de la interfaz**, no la autoridad del
   backend: un Líder ve la grilla que el backend real le negaría con 403.
2. **Las escrituras de catálogo no dejan historial.** Solo lo alimentan el guardado de la grilla y
   la publicación, que son los dos casos que el brief §12 pide mirar; el backend sí registra todas.
3. **El descanso y la jornada.** En el backend asignar un descanso no borra la asignación de turno
   —la anula la lectura—, así que quitar el descanso la devuelve; en el mock el día de descanso nace
   sin jornada, y quitarlo no la trae de vuelta.
4. **`/mi-horario` no tiene handler, y no se le va a escribir uno.** El mock no tiene sesión, así que
   no puede saber de quién es el horario; elegir un agente sembrado sería inventar el dato. Con
   `NEXT_PUBLIC_OPS_MOCKS=true` la ruta responde 404 "ruta sin mock": **"Mi horario" se prueba solo
   contra el backend real**.

## Sonda de conexión (`hooks/`)

`useOpsSectionProbe` es provisorio, a diferencia del resto de `hooks/`: cada sub-pestaña
pide el recurso del que depende y muestra el estado real. Las cinco que necesitan una campaña
elegida sondean `/campanas`, que es su dependencia verdadera, en vez de inventar un id para pedir lo
suyo. Se va junto con el placeholder cuando cada sub-pestaña tenga su vista.

## Frontera

Dos direcciones, las dos verificadas por `npm run lint` (`no-restricted-imports` en
`.eslintrc.json`, regla del core de ESLint: sin dependencias nuevas):

1. **Nadie de afuera entra.** Ningún archivo del portal de Junta Directiva puede importar
   `@ops/*` ni `@/modules/*`. Las únicas excepciones son `src/app/(ops)/**` y
   `src/middleware.ts`, y solo por los barriles.
2. **El módulo solo consume el chasis por los adaptadores de T-000 §3.1/§3.2.** Lo
   permitido, y nada más:

   - `@/lib/api/client`, `@/lib/api/errors`
   - `@/lib/hooks/useAsyncResource`, `useAsyncAction`, `useAuth`, `useToast`,
     `useSuccessFlag`, `useNowTick`, `useDismissibleNotice`
   - `@/components/ui/**`, `@/components/layout/**`
   - `@/lib/utils/cn`, `week`, `time`, `date`, `csv`, `constants`, `role`
   - `@/types/session`

   Queda bloqueado el **dominio** del portal de Junta: `@/lib/api/employees`,
   `@/types/employee`, `@/lib/utils/scheduleStatus`, `@/components/dashboard/**`,
   `@/context/**`, `@/lib/session/**` y compañía. Si hace falta una pieza de esas, se
   envuelve con un adaptador propio dentro del módulo y se agrega acá y en `.eslintrc.json`
   en el mismo PR — nunca se abre la regla sin dejarlo escrito.

Para comprobar que la frontera sigue viva: agregá un import prohibido, corré `npm run lint`
y mirá que falle. Es el criterio de "hecho" de T-003.

## Divergencia declarada con T-001

`backlog/CONVENCIONES-T001.md` §1.1 proponía repartir el módulo por capas en las carpetas
existentes (`src/lib/api/ops/`, `src/components/ops/`, `src/lib/utils/ops/`…). T-003 lo
reemplazó por este módulo único, que es lo que permite expresar la frontera como una sola
zona de lint. El documento de T-001 queda como histórico; **la convención vigente sobre
dónde vive el código del módulo es este README.** El resto de T-001 (vocabulario único
ACTIVIDAD, nomenclatura, definición de "terminado") sigue en pie sin cambios.

## Utilidades de fechas, horas y franjas (T-010)

Toda la lógica de tiempo del módulo vive en `engine/` y su formato en `utils/format.ts`. Antes de
T-010 estaba repetida en **cinco archivos**: `engine/coverage.ts`, `mocks/handlers/program.ts`,
`mocks/handlers/coverage.ts`, `mocks/selfcheck.ts` y `mocks/generators/week.ts` tenían cada uno su
`minutesOf`, su cuenta de franjas, su chequeo de alineación o su regla de solape. Cuatro de ellos
reescribían `minutesOf` con el mismo cuerpo. Es justo lo que la grilla (BL-06) habría vuelto a
copiar una sexta vez.

| Qué | Dónde | Notas |
|---|---|---|
| `minutesOf`, `timeOf`, `hourLabelOf` | `engine/time.ts` | Minutos enteros, nunca horas decimales: los bordes de tramo se suman y comparan |
| `buildSlots`, `slotCount`, `slotIndexOf`, `slotAt`, `isAlignedToSlot` | `engine/slots.ts` | El tamaño de franja es **dato de la campaña**, nunca constante |
| `overlaps`, `overlapsMinutes`, `durationMinutes` | `engine/slots.ts` | `overlapsMinutes` es la definición única de "se cruzan" |
| `weekStartOf`, `weekDatesOf`, `weekNumberOf` | `engine/week.ts` | Semana lunes-domingo; el número es **ISO 8601** |
| `formatOpsDayLabel`, `formatOpsDate`, `formatSlotLabel`, … | `utils/format.ts` | Español, `es-CO`, zona del portal |

Dos reglas que todo lo de arriba respeta:

1. **Los intervalos son semiabiertos `[inicio, fin)`.** 07:00–07:30 y 07:30–08:00 son vecinas, no
   solapadas, y `operating_end` es la hora de cierre: no pertenece a ninguna franja. Un cierre a las
   20:30 con franjas de 30 minutos da 27 columnas, la última 20:00–20:30.
2. **Solo franjas completas.** El mismo rango con franjas de 60 minutos da 13 columnas y los 30
   minutos finales quedan afuera: media franja no es una columna, y el backend responde 422 a un
   tramo desalineado, así que ofrecerla sería ofrecer un guardado que va a fallar.

Las fechas se manejan como `IsoDate` ("YYYY-MM-DD") y la conversión a `Date` no sale de
`engine/week.ts`: una fecha suelta no tiene hora ni zona, y en cuanto se vuelve `Date` empieza a
tenerlas. La aritmética de días la hace el chasis (`@/lib/utils/week`), que ya resuelve el
calendario local; Colombia no tiene horario de verano, así que el día nunca se corre.

**Lo que T-010 no trae:** pruebas unitarias. El "Hecho cuando" de la tarea las pide, pero el
proyecto no tiene runner y agregarlo lo decide el usuario (AGENTS.md): es T-095. Los criterios de
aceptación de la tarea quedaron escritos como casos concretos —27 franjas de 30 minutos, 13 de 60,
los solapes de 07:00–08:00 contra 08:00–09:00, las semanas ISO del cruce de año— para que se porten
directo cuando el runner exista.

## Componentes compartidos (T-011)

La biblioteca interna del módulo, en `components/shared/`. Se apoya en la UI del chasis en vez de
reemplazarla: `Badge`, `EmptyState`, `ErrorState`, `Spinner`, `Table`, `Dialog` y `useToast` se
importan de `@/components/ui` y `@/lib/hooks` tal como están, porque envolverlos sería duplicar.
Acá vive sólo lo que el chasis no tiene o lo que necesita saber del dominio.

| Componente | Qué es | Quién lo usa hoy |
|---|---|---|
| `WeekSelector` | Atrás / adelante / "Esta semana". Markup puro: el estado es de `useWeekNavigation` | Mi horario, Programación, Descansos y la matriz de turnos |
| `ActivityChip` | Lo que hay en una celda, pintado con su color de T-009. Dos tamaños: `row` y `legend` | `MiHorarioView`; la grilla usa `resolveCellLabel` |
| `resolveCellLabel` | El nombre y el color de un `ProgramCellContent` resueltos contra los catálogos | igual que `ActivityChip` |
| `OpsSkeleton` | Placeholder de carga con la forma de lo que viene, en lugar de un spinner centrado | el estado `loading` de `MiHorarioView` |
| `WeekStateBadge` | En qué estado está una semana: "En construcción" / "Publicada" | **nadie todavía** (ver abajo) |
| `ProgramPalette` | La leyenda de la grilla y, para quien edita, con qué llenar lo marcado | `ProgramacionView` |
| `FloatingMenu` | Un menú de acciones pegado al botón que lo abre | `ProgramacionView` |

Cada uno lleva su ejemplo de uso en el TSDoc del archivo. **No hay Storybook** y no se agrega: es una
dependencia nueva y la decide el usuario (AGENTS.md).

### Por qué el estado de la semana no está en `WeekSelector`

El `weekStart` es lo que la pantalla usa para **pedir los datos**, así que no puede vivir dentro del
markup que lo muestra. `useWeekNavigation` lo tiene —con el tope de ±N semanas y la resolución del
lunes después de montar, que evita el desajuste de hidratación— y el selector sólo pinta lo que el
hook resolvió.

Con `inUrl` la semana vive en `?semana`: la comparten Programación, Descansos y la matriz de turnos, y
el menú la lleva de una a otra junto con la campaña. **`ProgramacionView` tiene su propia resolución**
del mismo parámetro, porque además ofrece las semanas como lista para copiarlas.

### Lo que T-011 no construyó, y por qué

El desglose de la tarea pedía diez piezas. Se construyeron las que tienen un consumidor real: el
"Hecho cuando" exige componentes *usados al menos en una pantalla*, y hoy la única pantalla de
verdad es `mi-horario`. Las demás quedan para cuando llegue la suya, porque un componente sin
consumidor es un andamio que su pantalla reescribe.

| Pieza | Por qué no | Dónde va |
|---|---|---|
| `FiltroCampaña` | Ninguna pantalla filtra por campaña todavía; el agente tiene una sola y sale de `/mi-horario` | la grilla, BL-06 |
| `SelectorFecha` | Mi horario navega por semana, no por día | Cobertura, T-074 |
| Barra de acciones contextual | No hay acciones: `mi-horario` es de sólo lectura por construcción | la grilla, BL-06 |
| `ConfirmDialog` | El chasis ya tiene `Dialog` y `Modal`, y no hay escritura que confirmar | el primer flujo de escritura |
| Toasts y `EmptyState` del módulo | Ya los da el chasis y el módulo los usa | — |

`WeekStateBadge` sí se construyó aunque no tenga consumidor: su copy y su cantidad de estados eran
una decisión que convenía cerrar ahora —el backlog pedía "Borrador / Publicada / Modificada", que
contradice el contrato y las convenciones— y no dejarla para que la resolviera la pantalla apurada.
Su consumidor real es T-079 (BL-08).
