## ADDED Requirements

### Requirement: Listado de deportes
El sistema SHALL ofrecer `GET /deportes`, sin sesión, que devuelve los deportes activos como array `[{ id, nombre, tipoMarcador }]`, ordenados por nombre sin distinguir mayúsculas, sin paginado.

#### Scenario: visitante lista deportes
- GIVEN deportes activos y uno dado de baja
- WHEN un visitante sin sesión llama `GET /deportes`
- THEN recibe 200 con solo los activos, ordenados por nombre, con `Cache-Control: public, max-age=300`

#### Scenario: límite
- WHEN el mismo cliente supera 60 pedidos en un minuto
- THEN responde 429

### Requirement: Plantillas del sistema y personalizadas
Cada plantilla SHALL pertenecer a exactamente un deporte y SHALL ser del sistema (sin dueño) o personalizada de un organizador. El nombre SHALL ser único sin distinguir mayúsculas entre las del sistema de un deporte y, por separado, entre las de un mismo organizador y deporte.

#### Scenario: mismo nombre en distintos dueños
- WHEN existen "Clásica" del sistema para Fútbol y "Clásica" personalizada de un organizador para Fútbol
- THEN son plantillas distintas, con ids y reglas propias

### Requirement: Listado de plantillas
El sistema SHALL ofrecer `GET /plantillas`, solo para ADMIN y SADMIN, con `deporteId` opcional, que devuelve plantillas activas de deportes activos como `[{ id, deporteId, nombre, descripcion, tipo, organizadorId, reglas: { resultadoExacto, aciertoGanador } }]`. Un ADMIN SHALL ver las del sistema y las propias; un SADMIN, todas.

#### Scenario: ADMIN no ve plantillas ajenas
- GIVEN una plantilla del sistema y personalizadas de los ADMIN A y B, todas de Fútbol
- WHEN A llama `GET /plantillas?deporteId=<Fútbol>`
- THEN recibe la del sistema y la suya, con las del sistema primero, y no la de B

#### Scenario: SADMIN ve todas
- WHEN un SADMIN llama `GET /plantillas`
- THEN recibe las del sistema y las de A y B, cada una con `tipo` y `organizadorId`

#### Scenario: filtro inválido o sin resultados
- WHEN `deporteId` no es un UUID, THEN responde 400
- WHEN `deporteId` no existe o está inactivo, THEN responde 200 con `[]`

#### Scenario: acceso
- WHEN llama un visitante sin sesión, THEN responde 401
- WHEN llama un JUGADOR o un SUPERVISOR, THEN responde 403

### Requirement: Plantilla usable por el torneo
`POST /torneos` y `PATCH /torneos/:id` SHALL aceptar solo una plantilla activa, del deporte del torneo y que sea del sistema o del organizador del torneo. Si no, SHALL responder 400 en `plantillaId`. `PATCH` SHALL permitir cambiar la plantilla solo sin partidos jugados, re-copiando sus reglas.

#### Scenario: plantilla de otro organizador
- WHEN el ADMIN A crea un torneo con la plantilla personalizada de B
- THEN responde 400 en `plantillaId` con el mismo mensaje que una plantilla inexistente

#### Scenario: plantilla propia
- WHEN A crea un torneo de Fútbol con su plantilla personalizada de Fútbol
- THEN se crea y copia sus reglas

#### Scenario: SADMIN edita un torneo ajeno
- GIVEN un torneo de A
- WHEN un SADMIN le asigna una plantilla personalizada de A
- THEN se actualiza
- WHEN le asigna una plantilla personalizada del propio SADMIN
- THEN responde 400 en `plantillaId`

#### Scenario: plantilla de otro deporte
- WHEN se crea un torneo de Fútbol con una plantilla de Tenis
- THEN responde 400 en `plantillaId`

#### Scenario: cambiar de deporte sin elegir plantilla
- GIVEN un torneo de Fútbol con plantilla de Fútbol, sin participantes, equipos ni partidos
- WHEN el organizador cambia el deporte a Tenis sin `plantillaId`
- THEN responde 400 en `plantillaId`

#### Scenario: cambiar plantilla con partidos jugados
- WHEN el organizador cambia `plantillaId` de un torneo con un partido jugado
- THEN responde 409
- AND la misma validación se repite bajo el lock del torneo, por si un resultado entra en paralelo

#### Scenario: misma plantilla
- WHEN el organizador envía en `PATCH` el mismo `plantillaId` que ya tiene el torneo, aun con partidos jugados
- THEN es un no-op: no responde 409 ni re-copia reglas

#### Scenario: quitar la plantilla
- GIVEN un torneo sin partidos jugados
- WHEN el organizador envía `plantillaId: null`
- THEN el torneo queda sin plantilla y sin reglas copiadas (como uno creado sin `plantillaId`)

#### Scenario: cambiar de deporte con la plantilla actual dada de baja
- GIVEN un torneo cuya plantilla está inactiva
- WHEN el organizador cambia el deporte sin `plantillaId`
- THEN responde 400 en `plantillaId` ("La plantilla del torneo ya no está disponible: elegí una del nuevo deporte")

#### Scenario: torneo legado desparejo
- GIVEN un torneo existente cuya plantilla es de otro deporte
- WHEN el organizador edita solo el nombre
- THEN se actualiza y sus reglas no cambian

### Requirement: Privacidad de las plantillas personalizadas (d25)
Ninguna respuesta SHALL exponer el nombre, la descripción ni las reglas de una plantilla personalizada a quien no es su dueño ni SADMIN, ni SHALL confirmar que existe.

#### Scenario: Ana no ve la plantilla de Beto
- GIVEN una plantilla personalizada de Beto
- WHEN Ana (ADMIN) llama `GET /plantillas`, con o sin `deporteId`
- THEN la plantilla de Beto no aparece
- WHEN Ana la usa en `POST /torneos` o `PATCH /torneos/:id`
- THEN responde 400 con el mismo cuerpo que para una plantilla inexistente, aunque además sea de otro deporte

#### Scenario: id de plantilla en los torneos (hallazgo de la implementación)
- GIVEN un torneo público de Beto con su plantilla personalizada
- WHEN cualquiera, incluso sin sesión, llama `GET /torneos`
- THEN la tarjeta completa incluye `plantillaId` (contrato existente, no se cambió)
- AND ese id es opaco: ningún endpoint devuelve el nombre, la descripción ni las reglas de una plantilla o de un torneo a partir de él, y usarlo responde como una plantilla inexistente
- NOTE: los puntos obtenidos que ven los participantes (pronósticos, posiciones) permiten deducir los puntos por acierto del torneo del que participan; es inherente al producto

### Requirement: Catálogo por defecto
El sistema SHALL proveer una migración idempotente. Las plantillas existentes SHALL quedar como del sistema, con deporte asignado. La migración SHALL cargar Fútbol (goles), Pádel (sets), Básquet (puntos) y Tenis (sets), cada uno con las plantillas del sistema Clásica (exacto 3, ganador 1) y Exacta (exacto 5, ganador 1). Los ids SHALL ser generados por la base y la idempotencia SHALL ser por nombre.

#### Scenario: re-ejecución
- GIVEN la migración ya corrida y un deporte del seed dado de baja
- WHEN se corre otra vez
- THEN no falla, no duplica filas y el deporte sigue dado de baja

#### Scenario: no pisa cambios del administrador
- GIVEN una plantilla del seed dada de baja, con otra descripción o con otros puntos
- WHEN se corre otra vez
- THEN queda como estaba: las reglas del seed solo se cargan en plantillas del sistema con esos nombres que no tienen ninguna regla

#### Scenario: plantilla existente sin torneos
- GIVEN una plantilla existente que no usa ningún torneo
- WHEN se corre la migración
- THEN aborta sin aplicar nada, con el nombre y el id de la plantilla

#### Scenario: plantilla existente usada en varios deportes
- GIVEN una plantilla usada por torneos de dos deportes
- WHEN se corre la migración
- THEN toma el deporte con más torneos (empate: el menor id)

### Requirement: Selects dinámicos en el front
El front SHALL llenar los selects de deporte y plantilla siempre desde `GET /deportes` y `GET /plantillas?deporteId=`, sin ids fijos ni nombres hardcodeados, y SHALL soportar una lista vacía, una opción o muchas.

#### Scenario: cambia el catálogo
- WHEN se agrega un deporte o un organizador crea una plantilla
- THEN aparece en los selects sin cambiar el código del front
