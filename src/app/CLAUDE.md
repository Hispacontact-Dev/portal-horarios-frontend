# Rutas (`src/app/`)

- Las páginas orquestan: sin fetching ni lógica de negocio. Eso vive en `src/lib/api/` y `src/lib/hooks/`.
- El módulo de agentes tiene su grupo de rutas `(ops)/` con su propio `layout.tsx` y su propia navegación; no se toca `components/dashboard/Sidebar.tsx` salvo el único ítem de entrada permitido por T-001 §1.2.
- `app/globals.css` no se modifica. Rutas URL y copy visible en español; identificadores en inglés.
- Vocabulario: la palabra `skill` (y habilidad/competencia) está prohibida; el concepto es "actividad".
- Verificación mínima: `npm run lint` + `npm run build` y chequeo manual en la ruta afectada.
