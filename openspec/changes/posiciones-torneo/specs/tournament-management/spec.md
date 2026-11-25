## ADDED Requirements

### Requirement: Tabla de posiciones paginada
El sistema SHALL exponer `GET /torneos/:torneoId/posiciones`, que devuelve `{ data, meta }`. Cada fila incluye posición, usuario (id, nombre y apellido), puntos, aciertos exactos, aciertos de ganador, pronósticos evaluados y si recibe premio. El email nunca se devuelve.

#### Scenario: un usuario buscado conserva su posición
- **WHEN** se busca a un jugador que está en el puesto 7
- **THEN** la respuesta lo muestra con `posicion` 7

#### Scenario: torneo privado sin acceso
- **WHEN** un anónimo o alguien que no es miembro pide las posiciones de un torneo privado
- **THEN** responde 403

#### Scenario: búsqueda por email
- **WHEN** quien no gestiona el torneo envía un email en `busqueda`
- **THEN** el email no se usa como filtro, y solo se compara contra nombre y apellido
