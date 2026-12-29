# Cliente de API (`src/lib/api/`)

- Toda llamada HTTP pasa por `client.ts` (`apiFetch`): arma `Authorization`, parsea `ApiError` y avisa cuando la sesión deja de ser válida. Nada de `fetch` suelto en componentes, páginas ni hooks.
- Código del módulo de agentes: `src/lib/api/ops/*.ts`; solo llama a `apiFetch`. Sus tipos viven en `src/types/ops/`.
- Los tipos reflejan el contrato del backend (`../Portal-Horarios-Backend/`, `backlog/ANEXO-A-T005-CONTRATO-API.md`); no se cambian para acomodar la UI.
- Errores de negocio: 403, 404, 409 y 422 con `{"detail": string}`. El 409 de la grilla (`expected_updated_at`) necesita flujo de recuperación en la UI.
- Si el endpoint no existe todavía, se refleja el estado real (placeholder, loading, error); no se simulan datos fuera de la capa mock marcada.
