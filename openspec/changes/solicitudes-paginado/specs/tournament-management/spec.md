## MODIFIED Requirements

### Requirement: Listado de solicitudes de ingreso
El sistema SHALL exponer `GET /torneos/:torneoId/solicitudes` paginado (`page`, `limit`), en orden FIFO, solo para SADMIN, el organizador o un supervisor del torneo, con respuesta `{ data, meta }`.

#### Scenario: sin estado
- **WHEN** el organizador pide el listado sin `estado`
- **THEN** devuelve todas las solicitudes, de cualquier estado

#### Scenario: bandeja de pendientes
- **WHEN** el organizador pide `estado=pendiente&limit=10`
- **THEN** devuelve hasta 10 solicitudes pendientes, de la más vieja a la más nueva, y `meta.total` con el total de pendientes

#### Scenario: búsqueda por parte del email
- **WHEN** el organizador busca `ana@`
- **THEN** devuelve las solicitudes cuyo solicitante tiene ese texto en el email, el nombre o el apellido

#### Scenario: página fuera de rango
- **WHEN** se pide una página mayor que `totalPages`
- **THEN** responde 200 con `data` vacío y el `total` real

#### Scenario: un jugador pide el listado
- **WHEN** un jugador que no gestiona el torneo pide el listado
- **THEN** responde 403
