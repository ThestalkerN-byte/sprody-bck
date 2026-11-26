# Buscador general de usuarios

## Por qué
`POST /torneos/:torneoId/supervisores` recibe solo el `usuarioId`. El admin necesita encontrar a un usuario registrado por nombre o email para asignarlo como supervisor, y el SADMIN necesita buscar cualquier usuario para administrarlo (petición 6).

## Qué cambia
- Nuevo `GET /usuarios?busqueda=&limit=`, solo ADMIN y SADMIN.
- `busqueda` obligatoria (3 a 100 caracteres); `limit` 10 por defecto, hasta 20 (ADMIN se recorta a 10).
- Respuesta `{ items, limit, hayMas }`, sin paginado ni total.
- Dos modos: SADMIN busca por subcadena y ve todo; ADMIN busca por email exacto o prefijo de "nombre apellido", solo activos, y ve el email solo si lo buscó completo.
- El usuario que busca no aparece en los resultados.
- 30 búsquedas por minuto.

## Impacto
- Migración `database/migrations/2026-11-27-buscador-usuarios.sql`: cuatro índices trigram sobre `usuarios`.
- `query-helpers.ts` se mueve de `src/torneos/dto/` a `src/infrastructure/http/` para compartirlo entre módulos.
- `AssignSupervisor` no cambia (sigue aceptando usuarios inactivos, decisión D6).
