# Diagrama de la base Sprody

El script que crea estas tablas está en [schema.sql](./schema.sql).

```mermaid
erDiagram
  roles ||--o{ usuario_roles : asigna
  usuarios ||--o{ usuario_roles : tiene
  usuarios ||--o{ sesiones : abre
  usuarios ||--o{ recuperaciones_password : solicita

  usuarios ||--o{ torneos : organiza
  deportes ||--o{ torneos : clasifica
  plantillas_puntuacion ||--o{ torneos : "sirve de base"
  plantillas_puntuacion ||--o{ reglas_puntuacion : define
  deportes ||--o{ plantillas_puntuacion : agrupa
  usuarios |o--o{ plantillas_puntuacion : "personaliza"
  torneos ||--o{ torneo_reglas_puntuacion : copia

  torneos ||--o{ torneo_equipos : incluye
  equipos ||--o{ torneo_equipos : participa
  torneo_equipos }o--o| usuarios : "a futuro"

  torneos ||--o{ torneo_supervisores : asigna
  usuarios ||--o| torneo_supervisores : supervisa
  torneos ||--o{ torneo_participantes : admite
  usuarios ||--o{ torneo_participantes : juega
  torneos ||--o{ torneo_favoritos : destaca
  usuarios ||--o{ torneo_favoritos : marca

  torneos ||--|{ rondas : define
  rondas ||--o{ partidos : agrupa
  torneo_equipos ||--o{ partidos : local
  torneo_equipos ||--o{ partidos : visitante

  partidos ||--o{ pronosticos : recibe
  usuarios ||--o{ pronosticos : "corresponde a"
  usuarios ||--o{ pronosticos : cargo

  torneos ||--o{ posiciones : ordena
  usuarios ||--o{ posiciones : acumula

  roles {
    uuid id PK
    string nombre
  }

  usuarios {
    uuid id PK
    string email UK
    string password_hash
    string nombre
    string apellido
    date fecha_nacimiento
    int pais_id
    int provincia_id
    int ciudad_id
    boolean activo
    boolean debe_cambiar_password
    timestamp password_actualizado_en
  }

  usuario_roles {
    uuid usuario_id FK
    uuid rol_id FK
  }

  sesiones {
    uuid id PK
    uuid usuario_id FK
    string refresh_token_hash UK
    timestamp expira_en
    timestamp revocada_en
  }

  recuperaciones_password {
    uuid id PK
    uuid usuario_id FK
    string token_hash UK
    timestamp expira_en
    timestamp usado_en
  }

  deportes {
    uuid id PK
    string nombre UK
    string tipo_marcador
    boolean activo
  }

  plantillas_puntuacion {
    uuid id PK
    uuid deporte_id FK
    uuid organizador_id FK "NULL = del sistema"
    string nombre
    boolean activa
  }

  reglas_puntuacion {
    uuid id PK
    uuid plantilla_id FK
    string codigo
    int puntos
  }

  torneos {
    uuid id PK
    uuid organizador_id FK
    uuid deporte_id FK
    uuid plantilla_id FK
    string nombre
    int cantidad_rondas
    string formato
    string visibilidad
    string ciudad
    string complejo
    timestamp fecha_limite_pronosticos
    string criterio_desempate
    int puestos_con_premio
    string token_invitacion
  }

  torneo_reglas_puntuacion {
    uuid id PK
    uuid torneo_id FK
    string codigo
    int puntos
  }

  equipos {
    uuid id PK
    string nombre
  }

  torneo_equipos {
    uuid id PK
    uuid torneo_id FK
    uuid equipo_id FK
    uuid usuario_id FK "nullable"
  }

  torneo_supervisores {
    uuid torneo_id FK
    uuid usuario_id FK
  }

  torneo_participantes {
    uuid torneo_id FK
    uuid usuario_id FK
  }

  torneo_favoritos {
    uuid torneo_id FK
    uuid usuario_id FK
  }

  rondas {
    uuid id PK
    uuid torneo_id FK
    int numero
  }

  partidos {
    uuid id PK
    uuid ronda_id FK
    uuid torneo_equipo_local_id FK
    uuid torneo_equipo_visitante_id FK
    timestamp fecha
    int marcador_local
    int marcador_visitante
    string estado
  }

  pronosticos {
    uuid id PK
    uuid partido_id FK
    uuid usuario_id FK
    uuid cargado_por_usuario_id FK
    int marcador_local
    int marcador_visitante
    int puntos_obtenidos
  }

  posiciones {
    uuid id PK
    uuid torneo_id FK
    uuid usuario_id FK
    int puntos
    int aciertos
    int puesto
    boolean recibe_premio
  }
```
