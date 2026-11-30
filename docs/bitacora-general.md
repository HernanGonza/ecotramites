# Bitácora general — sesión del 2026-10-31

Resumen de lo trabajado con Claude Code. Cada módulo tiene además su bitácora/README propios
(`apps/api/src/modules/<módulo>/docs/`). El checklist para el servidor está en `docs/lunes.md`.

## Qué se hizo
1. **Módulo Registro de consultores** (`cons_*`, `/pagar/consultores`): primero se hizo sin histórico y se corrigió; quedó clon completo de
   fitosanitarios (titulares, vínculos, certificados, renovación, "Mis certificados", QR, avisos).
2. **Módulo Reservas privadas** (`res_*`, `/pagar/reservas`): clon de consultores. Tipo único provisorio `reserva-privada`; etiqueta =
   nombre de la reserva; documento que vence = libre deuda de inmobiliario. El usuario avisó que **su proceso real será distinto** (por ahora quedó igual).
3. **Mejoras del panel de técnicos** (en los 3 módulos): badge de solicitudes nuevas en "Primera vez / Renovaciones" (baja al "tomar"),
   refresco automático cada 30 s, pestaña "Certificado emitido", certificado visible (y PDF) dentro de la solicitud, botón "Volver" que
   siempre vuelve a la pantalla anterior.
4. **Página pública**: trámites en 3 columnas por categoría; se actualiza sola (cada 10 s) según módulos encendidos, aviso y mantenimiento.
5. **Administración del sistema** (`apps/sistema`, :5177, `/api/sistema`): solo admin/superadmin de Ecodatos. Módulos (encender/apagar: desaparece
   de la página y la API pública responde 404), Mantenimiento y avisos, Estado, Auditoría, Accesos.
6. **Logins**: todo contra Ecodatos. Panel de Recaudaciones: admin/superadmin o área `recaudaciones`. `ADMIN_SIN_LOGIN` eliminado.
7. **Migraciones nuevas**: 0012–0015 (consultores y reservas), 0016 (área Recaudaciones + RPC de estadísticas para Ecodatos), 0017 (`pagos.sistema_config`).

## Decisiones del dueño (nuevas)
- Cada módulo es **autónomo**: sin imports cruzados, se copia y adapta; solo lo transversal va en lo general.
- Apagar un módulo no borra nada; los paneles de técnicos y el QR de certificados ya emitidos siguen andando.
- Contaduría/Recaudaciones no ve lo técnico; los admins técnicos tienen su pantalla aparte.
- **No tocar la carpeta `ecodatos`** (se usa solo para ver la estructura). La pantalla de estadísticas dentro de Ecodatos queda para después;
  el RPC `public.recaudacion_estadisticas(p_desde, p_hasta)` ya está listo.
- Esquema `public` = Ecodatos (las migraciones las corre el dueño; no reescribir las ya aplicadas). Esquema `pagos` = nuevo, se puede cambiar.

## Decisiones abiertas
- ~~Fila real que abortaba la 0010~~ resuelto: la 0010 ya está aplicada en Ecodatos. ~~`formulario_id`~~ resuelto (2026-11-16): el export `fitosanitarios_domisanitarios_rows.json` muestra una fila creada por nuestra API (que no manda `formulario_id`) con el campo ya completo, o sea que Ecodatos lo completa solo (default o trigger); `user_id`/`created_by` quedan en null. El JSON no tiene datos personales y queda ignorado por git (`*_rows.json`).
- Requisitos, tipos y tasas de consultores y reservas son **provisorios** hasta que cada área confirme.
- Proceso real de Reservas privadas (distinto al clonado).

## Pendiente
- **Pasarela de pagos**: formulario verificado en sandbox, rutas, conciliación y lote hechos; falta la habilitación del banco y el alta de las URL de aviso. Ver `docs/pasarelas.md`.
- Pantalla de estadísticas dentro de Ecodatos.
- Probar todas las pantallas en el navegador y el login real de Ecodatos (no se pudo en la sesión).
- Ideas del sistema no hechas: sesiones/enlaces activos, reintento de avisos fallidos, vista de la config de cada trámite.

## Estado del repo
Nada está commiteado (rama `develop`). Datos de prueba en la base local: solicitudes CONS-/RES- de simulación.

## Cierre del 2026-11-16 (sistema central)
Hecho: pago de varias solicitudes en una orden (sin descuentos), conciliación diaria, guardas y alertas, sesión única de empleados (`packages/sesion`), Recaudaciones en solo lectura, `.mcp.json` fuera de git, botón Pagar probado en el sandbox. Migraciones 0001–0018 aplicadas en Ecodatos.
Para el siguiente día: (1) TRUST_PROXY: poner `2` en el server y pedir al gateway 10.0.0.20 que agregue `X-Forwarded-For` (HAProxy `option forwardfor`), luego `3` y re-medir (ver `docs/despliegue-docker.md`); (2) re-probar los endpoints del banco (siguen en 403); (3) cron, URLs de aviso y Docker quedan para el despliegue final (falta dominio). Foco: solo el sistema central; consultores y reservas, aparte.

## 2026-11-17 · Solicitud completa: cuatro barreras (fitosanitarios)
1. Formulario: el botón "Enviar" se calcula también con lo escrito en pantalla (requisitosPendientes) y la función se niega si falta algo.
2. API del solicitante: `/solicitud/enviar` → 400 con la lista; se vuelve a controlar con la fila bloqueada (`requisitosFaltantes`).
3. Panel del técnico: `aprobar` → 409 si está incompleta; el botón Aprobar se deshabilita y explica qué falta.
4. Postgres (migración 0019): triggers `fito_solicitudes_completa_alta/estado` exigen todo al pasar a enviada o aprobada. Probado con 12 intentos directos en SQL y con el trigger apagado a propósito (la API del panel igual rechazó).

## Cierre del 2026-11-17
Hecho hoy: bandeja de mails relee el archivo compartido; cuatro barreras de solicitud completa en fitosanitarios (front, API enviar, API/panel aprobar, Postgres 0019) con mensajes por campo en pantalla; circuito completo probado en el navegador (formulario, técnico, pago sandbox, conciliación, mail final); la página de retorno confirma con el banco (tope 5 s por orden, 30/min).
Pendiente tuyo: correr la migración 0019 en el servidor y anotarla en pagos._migraciones; commit (archivos nuevos: packages/sesion/, core/pagos-online.ts, conciliacion.ts, conciliar-pagos.ts, routes/pagos.ts, migraciones 0018 y 0019, .mcp.json.example); TRUST_PROXY=2 y pedir X-Forwarded-For al gateway; cron de pagos:conciliar y URLs de aviso en el panel del banco (necesitan dominio final); probar Forestal y producción con el banco; asignar el área Recaudaciones.
Cómo volver a levantar lo local: npm run db:local; API con PAYMENT_PROVIDER=macroclick contra botonera_local (scratchpad api.sh, se pierde al reiniciar); front npm run dev:web; paneles con VITE_AUTH_LOCAL=true npm run dev:paneles. Los datos de prueba de la base local (solicitud FITO-2026-000003) se pueden borrar.
