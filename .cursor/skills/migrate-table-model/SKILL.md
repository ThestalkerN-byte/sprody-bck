---
name: migrate-table-model
description: >
  Maps one Sprody PostgreSQL table from database/schema.sql into a clean-architecture
  domain interface, entity, and persistence model. Use when the user asks to migrate
  a table, generate or continue models from the database, modelar la siguiente tabla,
  or turn schema columns into backend structures.
---

# Migrar una tabla al dominio

Generá **una sola tabla** por pedido. Si piden todas, hacé la próxima que falte y detenete.

## Elegir la tabla

1. Leé [reference.md](reference.md) y el `CREATE TABLE` de esa tabla en `database/schema.sql`.
2. Si nombran una tabla, usá esa. Si dicen «la siguiente» o no nombran ninguna, tomá la primera de [reference.md](reference.md) que todavía no tenga `*.model.ts`.
3. `usuarios` ya está migrada. No la regeneres. `SuperAdmin` no es una tabla.

## Archivos

Creá solo estos tres, en la carpeta de [reference.md](reference.md), imitando `src/domain/abstract/users/`:

| Archivo | Contenido |
|---|---|
| `i<Entity>.ts` | Contrato del dominio. Sin nombres de columnas. |
| `<entity>.ts` | Clase inmutable que implementa la interfaz. |
| `<entity>.model.ts` | Fila de la tabla, más `to<Entity>` y `to<Entity>Model`. |

Agregá `<entity>.model.spec.ts` con el ida y vuelta.

No crees repositorios, módulos Nest ni SQL.

## Reglas de mapeo

- La entidad usa propiedades en inglés, `camelCase`. El modelo usa los nombres de columna exactos.
- `id` es `UUID` (`crypto`) en la entidad y `string` en el modelo. En `to<Entity>`, casteá con `as UUID`.
- `nombre` → `name`. `*_id` → `*Id`. `activo` → `active`. `debe_*` boolean → `must*`. `password_hash` → `passwordHash`.
- Un `CHECK` se representa con un union type de los literales de la base, igual en la entidad y en el modelo.
- Una columna nullable es `T | null` en ambos lados.
- `created_at` y `updated_at` existen solo en el modelo. El resto de las columnas, incluidas `asignado_en`, `fecha_alta`, `marcado_en` y `fecha`, son campos del dominio.
- Firma del mapper de vuelta:
  - sin `created_at` ni `updated_at`: `to<Entity>Model(entity)`
  - solo `created_at`: `to<Entity>Model(entity, createdAt: Date)`
  - solo `updated_at`: `to<Entity>Model(entity, updatedAt: Date)`
  - ambos: `to<Entity>Model(entity, { createdAt, updatedAt })`
- La entidad no importa el modelo. El modelo importa la entidad.
- Imports relativos con sufijo `.js`. Comillas dobles e indentación de 4 espacios, como `user.ts`.
- Si cambia el constructor de `User`, actualizá `SuperAdmin` para que siga compilando. No completes `iSuperadmin.ts` ni `superadmin.model.ts` por esta migración.

## Esqueleto

```typescript
import { UUID } from "crypto";

export interface IRole {
    readonly id: UUID;
    readonly name: "superadmin" | "organizador" | "supervisor" | "jugador";
}

export class Role implements IRole {
    constructor(
        public readonly id: UUID,
        public readonly name: IRole["name"],
    ) {}
}
```

```typescript
import { UUID } from "crypto";
import { Role } from "./role.js";

export interface RoleModel {
    id: string;
    nombre: Role["name"];
}

export function toRole(model: RoleModel): Role {
    return new Role(model.id as UUID, model.nombre);
}

export function toRoleModel(role: Role): RoleModel {
    return { id: role.id, nombre: role.name };
}
```

`roles` no tiene timestamps: el ejemplo no recibe fechas. Si la tabla sí los tiene, seguí la firma de `toUserModel`.

## Verificar

1. El spec arma una fila con un UUID fijo y fechas fijas, hace `to<Entity>` y después `to<Entity>Model`, y espera la misma fila.
2. Corré ese spec y `./node_modules/.bin/tsc -p tsconfig.build.json --noEmit --pretty false`.
3. En la respuesta, nombrá la tabla hecha y la próxima que falta. No arranques la próxima.
