# Migración del SQL explícito a procedimientos almacenados

Archivo de instalación: [stored-procedures.sql](stored-procedures.sql).

Se migraron 60 llamadas de equipos, jugadores y torneos a 50 procedimientos con prefijo **sp_ap_**. Incluye el QueryBuilder activo, filtros opcionales, clasificaciones, calendario y persistencia del draft en lotes JSON. Los repositorios de TypeORM permanecen como estaban, según el alcance acordado.

## Importación

Requiere MySQL 8.0.21 o posterior (incluido 8.4) y el esquema existente. No es un instalador de una base vacía: no crea tablas ni carga datos.

1. Abrir stored-procedures.sql en MySQL Workbench.
2. Seleccionar como esquema predeterminado la misma base que usa la API.
3. Ejecutar el archivo completo, incluidos los delimitadores.
4. Ejecutar [verify-stored-procedures.sql](verify-stored-procedures.sql). Debe devolver 92 filas con estado OK: 79 SP con prefijo sp_ap_ y 13 preexistentes. Comprueba presencia y cantidad de parámetros, sin ejecutar lógica de negocio.
5. Desplegar la API después de importar y probar sobre una base de prueba.

Alternativamente, desde la raíz del proyecto, iniciar el cliente:

~~~text
mysql --host=TU_HOST --user=TU_USUARIO --password --database=TU_BASE --default-character-set=utf8mb4
~~~

Dentro del cliente:

~~~sql
SOURCE sql/stored-procedures.sql;
SOURCE sql/verify-stored-procedures.sql;
~~~

La cuenta que importa necesita permisos para crear y reemplazar rutinas. La cuenta de la API necesita EXECUTE y los permisos sobre tablas que ya usaba: los SP nuevos utilizan SQL SECURITY INVOKER.

Cada definición contiene DROP PROCEDURE IF EXISTS seguido de CREATE PROCEDURE. Reimportar reemplaza exclusivamente los SP incluidos con prefijo sp_ap_; no elimina tablas ni ejecuta escrituras de negocio. Revisar las concesiones específicas de rutinas después de reemplazarlas.

## Resultados y transacciones

Las lecturas nuevas devuelven un conjunto de filas. Las escrituras devuelven explícitamente affectedRows y, en los INSERT, insertId. El adaptador shared/database/stored-procedure.ts extrae ese resultado de CALL y descarta el paquete final del protocolo.

Los SP nuevos no hacen COMMIT, ROLLBACK ni inician transacciones. Los servicios mantienen sus transacciones y pasan el mismo EntityManager o QueryRunner al adaptador. Los bloqueos del draft también se adquieren y liberan en esa conexión.

Las asignaciones y logs del draft se envían como JSON parametrizado y se procesan con JSON_TABLE, manteniendo lotes de 700 y 800 registros. La selección de jugadores y las reglas del draft continúan en TypeScript.

Los listados de ofertas comparten consultas con subconsultas independientes para jugadores solicitados y ofrecidos. Esto evita multiplicar los arrays al combinar ambas relaciones y reemplaza el JSON_ARRAYAGG(DISTINCT ...) anterior de pendientes, que no es sintaxis admitida por MySQL.

## Edición de resultados

GET y PUT /api/v1/tournament/rounds/:roundId/result usan sp_ap_get_round_result, sp_ap_get_round_result_events, sp_ap_lock_round_for_result y sp_ap_replace_match_result. El PUT exige JWT de administrador (idRol = 1). Solo admite partidos jugados (state = 1) que no sean nulos, y rechaza los partidos KO de una llave ya cerrada (ties.isFinished = 1), porque no recalcula al ganador.

sp_ap_replace_match_result compara los eventos recibidos con los guardados por equipo, jugador, tipo y minuto:

- Los eventos que coinciden se conservan con su id. Así se mantienen el orden de las tarjetas, la semana de inicio de las lesiones y las sanciones ya cumplidas. Sus notas solo se actualizan si el body envía notes.
- Los eventos quitados se borran junto con sus tarjetas, lesiones y sanciones.
- Los eventos nuevos siguen las reglas de sp_save_match_report: tarjetas, roja, doble amarilla, lesión con tournament_rules y valores por defecto. Para la semana de una lesión nueva se toma la semana asignada al partido y, si no tiene, la semana actual.

Después se recalculan:

- las dobles amarillas de la ronda;
- la acumulación de amarillas de los jugadores afectados, contada en orden cronológico (fase, fecha o ronda, id) en lugar de por id;
- las estadísticas, mediante sp_recalculate_statistics.

Las sanciones nuevas cuyo período ya se jugó quedan como SERVED.

Requiere MariaDB 10.6+ o MySQL 8.0.21+ (JSON_TABLE y funciones de ventana) y los permisos CREATE TEMPORARY TABLES y EXECUTE sobre sp_recalculate_statistics y fn_get_current_week. match_events.eventType solo admite GOAL, YELLOW, RED e INJURY, y la API rechaza cualquier otro tipo.

## SP preexistentes

La API ya invocaba estos procedimientos, pero sus definiciones no están en el repositorio. Deben conservarse o exportarse desde la base original. El archivo no los modifica ni inventa su lógica:

- sp_create_match_report_draft
- sp_create_tournament
- sp_create_transfer_offer
- sp_get_injured_players
- sp_get_match_report_draft_detail
- sp_get_team_detail
- sp_get_tournament_rounds_by_matchday_paginated
- sp_list_match_report_drafts
- sp_mark_round_as_null_match
- sp_preview_match_report
- sp_review_match_report_draft
- sp_review_transfer_offer
- sp_save_match_report

Para trasladar la aplicación a otra base, exportar también el esquema y estos SP preexistentes.

## Validación

~~~text
npm run build
node node_modules/jest/bin/jest.js --config test/stored-procedures.jest.json --runInBand
~~~

La suite incluye las pruebas existentes y pruebas de contratos de parámetros, resultados, IDs generados, rollback, lotes JSON y filtros con paginación.

En este entorno se validaron la compilación y las pruebas sin una base de datos. No se ejecutó la importación ni se probaron los SP contra MySQL. Antes del despliegue, validar estadísticas, ofertas, bajas, semanas y draft sobre una copia del esquema real.

Se conservaron los nombres y relaciones originales, incluidos los usos de players.teamId y players.idTeam. También se conserva la eliminación de tournament_statistics: debe ser un objeto actualizable, como ya exigía el código anterior. Las entidades del repositorio no describen todas las tablas usadas; no sustituyen la validación con el esquema real.

Referencias: [CALL y sus resultados](https://dev.mysql.com/doc/refman/8.4/en/call.html), [JSON_TABLE](https://dev.mysql.com/doc/refman/8.0/en/json-table-functions.html), [funciones de agregación JSON](https://dev.mysql.com/doc/refman/8.0/en/aggregate-functions.html).

## Calendario, capturas y eliminatorias

Antes de actualizar la API, ejecutar `sql/match-report-images.sql` y
`sql/tournament-bracket-settings.sql`, reimportar `sql/stored-procedures.sql`
y verificar el esquema con `sql/verify-stored-procedures.sql`.
La cuenta de la API necesita permisos de lectura y escritura sobre las tablas nuevas.

En una copia de la base, comprobar que `sp_create_match_report_draft` devuelve
el campo `draftId` y participa de la transacción abierta por la API. Probar
también la generación de un cruce de partido único y de ida y vuelta y su programación semanal.

## Configuración de competencias

Ejecutar `sql/tournament-competition-settings.sql` y aplicar una vez
`sql/tournament-competition-playoffs.sql` y después
`sql/tournament-competition-split-playoffs.sql`, antes de reimportar
`sql/stored-procedures.sql`. La tabla nueva guarda ascensos y descensos
y promociones de ascenso y descenso por torneo, con borrado en cascada.
La separación conserva los cupos anteriores como promociones de descenso. El formato conserva su relación con
`formats` y los partidos por llave se guardan en
`tournament_bracket_settings`.

## Fantasy

Ejecutar `sql/fantasy-lineups.sql` antes de reimportar `sql/stored-procedures.sql`.
Las tablas guardan los puestos por usuario, la semana, el contador de cambios y
la versión de la alineación. La cuenta de la API requiere acceso a las tablas nuevas.

Ejecutar después `sql/fantasy-scoring.sql` y antes de reimportar las rutinas.
El historial conserva los titulares para cada corte de puntuación. Se usa la
lunes a las 00:00, hora argentina, de la semana programada o de la fecha
propia del partido. Los partidos sin fecha quedan fuera del puntaje hasta
que se programen. Fantasy acumula los puntos de todas las competencias
en una sola clasificación y usa el mismo cálculo para el detalle semanal.
