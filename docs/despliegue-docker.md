> **Esquema viejo, ya no compatible** con `docker/nginx.conf` (desde 2026-12-28 el sistema vive en la raíz del dominio, sin `/pagos`). Vigente: `docs/despliegue-vm.md`.

# Despliegue en el dominio de ecodatos (`/pagos/...`)
> **Desde diciembre de 2026 el despliegue definitivo es la VM propia: ver `docs/despliegue-vm.md`.** Este documento queda para el modo prueba, la bandeja de mails, la limpieza de datos y el diagnóstico de `TRUST_PROXY`.


Reconvertido el 2026-11-12: en vez de colgar de la IP, todo cuelga del dominio `https://ecodatos.ecologia.misiones.gob.ar`
detrás del nginx de ecodatos, igual que la wiki (`/wiki/`) y Vaultwarden (`/claves/`).
**Las imágenes todavía no se construyeron** (no hay Docker en la máquina de desarrollo): lo primero en el server es
`docker compose up -d --build` y corregir lo que salga. Sí se verificó: `npm run build` de los fronts con las bases nuevas, el
typecheck de la API, y en local el circuito aprobada → pago simulado → certificado → PDF → mail en la bandeja.

## Rutas
| URL | Qué es |
|---|---|
| `/pagos/publico/` | botonera pública (sin cuenta, código por mail) |
| `/pagos/tecnicos/` | paneles de área (técnicos) |
| `/pagos/recaudaciones/` | Dirección de Recaudaciones |
| `/pagos/administracion/` | administración del sistema |
| `/pagos/mail/` | bandeja de los mails que el sistema no envía (antes iban a la consola) |
| `/pagos/api/…` | la API (el nginx interno la pasa a `api:3001/api/…`) |

`/pagos/` redirige a `/pagos/publico/`. La API no puede colgar de `/api/` porque el nginx de ecodatos ya usa esa ruta.

## Cómo está armado
- `docker-compose.yml`: `api` + `web` (nginx con los 4 fronts + la bandeja). **No publica puertos.**
- `docker-compose.prueba.yml`: modo prueba (sin pasarela): `NODE_ENV=staging`, `PAYMENT_PROVIDER=mock`, `EMISION_SIMULADA=1`,
  `MAIL_PROVIDER=consola`, volumen `mail_buzon` y el botón de pago simulado en el front (`VITE_PAGO_SIMULADO=1`).
- `docker-compose.ecodatos.yml`: `web` con `container_name: pagos-web` y unido a la red externa `supabase` (la del nginx de ecodatos).
- `docker/ecodatos-nginx-pagos.conf`: el bloque que se **pega en el nginx de ecodatos** (un solo `location ^~ /pagos/` con
  `resolver 127.0.0.11` y `proxy_pass` por variable, igual que `/wiki/` y `/claves/`; no saca el prefijo).
- Los fronts usan `VITE_BASE` (su ruta) + `BrowserRouter basename`, y `VITE_API_BASE=/pagos/api` para llamar a la API.
  Sin esas variables (desarrollo) todo sigue en `/` y `/api`.

## Pasos en el server (VM de ecodatos)
1. Clonar el repo y crear `.env` a partir de `.env.ecodatos.example` (DB, Supabase, `VERIFICACION_SECRETO`, etc.).
   Para una instalación **de prueba**, agregar `docker-compose.prueba.yml` a `COMPOSE_FILE` y definir `MAIL_PANEL_CLAVE`
   (sin ella la bandeja responde 403). Nunca en `ecotramites.ecologia.misiones.gob.ar`: la API no arranca.
2. Migraciones: `select count(*) from pagos._migraciones;` debe dar 25 (ver `docs/lunes.md`). Si falta alguna la API no arranca.
3. `docker compose up -d --build`
4. Pegar `docker/ecodatos-nginx-pagos.conf` dentro del `server { }` de `ecodatos/infra/nginx/nginx.conf` (junto a wiki y claves)
   y recargar: `docker exec app-formularios-nginx nginx -t && docker exec app-formularios-nginx nginx -s reload`.
   (El contenedor se llama así en `ecodatos/docker-compose.yml`; confirmar en el server.) **Hace falta que `pagos-web` ya esté
   levantado**: igual el `resolver` evita que nginx falle al arrancar si no está.
5. Verificar: `https://ecodatos.ecologia.misiones.gob.ar/pagos/api/health`, `/pagos/publico/`, `/pagos/mail/`, y entrar a
   `/pagos/tecnicos/`, `/pagos/recaudaciones/` y `/pagos/administracion/` con usuarios reales de Ecodatos.
6. Verificar `TRUST_PROXY`: la cadena es HAProxy → nginx de ecodatos → nginx de pagos → API (por defecto `3`). Si la IP que ve
   la API es la de un proxy (o se puede falsear `X-Forwarded-For`), corregir. Ver `mails-y-seguridad.md` del módulo de fitosanitarios.
7. Cron diario en el host: `docker compose exec -T api npm run tareas:diarias` (todos los módulos activos; también existen `fitosanitarios:tareas`, `consultores:tareas` y `reservas:tareas` por separado) y, con la pasarela real, `docker compose exec -T api npm run pagos:conciliar` (sale con código 1 si el banco no responde). La conciliación, cada 15 minutos.

## Verificar TRUST_PROXY (medido el 2026-11-16: estaba mal; ahora 2 hasta que el gateway informe la IP)
Resultado del diagnóstico: conexión directa `172.22.0.3` (nginx de pagos), `X-Forwarded-For: 10.0.0.20, 172.18.0.8` (gateway, nginx de ecodatos). Hay **2 proxies de confianza**, y la IP del cliente no llega: el gateway 10.0.0.20 no la agrega. Por eso `TRUST_PROXY=2` (no falsificable, pero todos figuran como 10.0.0.20) y, cuando el gateway agregue `X-Forwarded-For` (HAProxy: `option forwardfor`), `TRUST_PROXY=3`.
Síntomas vistos en el server: desde el navegador la IP guardada es siempre `10.0.0.20` (el gateway) y con `curl -H "X-Forwarded-For: 9.9.9.9"` la API guarda `9.9.9.9`.
Significa dos cosas: (1) el gateway **no le pasa al resto la IP real del cliente** (la oculta o no agrega `X-Forwarded-For`), y (2) `TRUST_PROXY=3` es **más alto** que los proxies reales, así que la API cree lo que escribe el cliente.
Consecuencias: todos los contribuyentes comparten un mismo tope por IP (uno solo puede bloquear a los demás) y un atacante lo esquiva falsificando el encabezado.
Cómo ajustarlo: abrir **Estado del sistema** (administración) desde el navegador: muestra `TRUST_PROXY`, "tu IP según la API", la conexión directa y el `X-Forwarded-For` que llegó.
- Cuenta las IPs de `X-Forwarded-For` + la conexión directa: son los saltos reales hasta tu navegador. `TRUST_PROXY` = cantidad de proxies **de confianza** (los del ministerio), sin contar al cliente.
- Si en esa lista **no aparece tu IP real**, el problema está en el gateway (HAProxy: `option forwardfor`; o está haciendo NAT y reemplaza el origen): hay que arreglarlo ahí, no se puede resolver desde la API.
- Tu IP real tiene que ser el valor de "Tu IP según la API", y con el `curl` falsificado no puede salir `9.9.9.9`.

## Pago simulado (para la demostración)
En `/pagos/publico/`, una solicitud **aprobada** muestra «Pagar la tasa (simulado)». Al apretarlo: pasa a pagada, se emite el
certificado, llega el mail «pago recibido» (se ve en `/pagos/mail/`) y la pantalla muestra «Ver el certificado (PDF)» con el QR de
verificación. Rutas de la API (solo con `EMISION_SIMULADA=1` y fuera de producción): `POST /<modulo>/solicitud/pagar-simulado` y
`GET /<modulo>/solicitud/certificado/pdf`, ambas con la sesión del solicitante. Cuando exista la pasarela real, el botón se reemplaza
por el checkout (ver `docs/pasarelas.md`) y esto se apaga sacando `docker-compose.prueba.yml`.

## Bandeja de mails
Con `MAIL_PROVIDER=consola` la API guarda los últimos 200 mails (en memoria y en `/data/mail/mails.jsonl`, volumen `mail_buzon`)
y los sirve en `GET /pagos/api/mail`; la pantalla `/pagos/mail/` se refresca sola cada 3 s, destaca el código de verificación
y muestra el mail como lo vería la persona. Sigue saliendo también por el log del contenedor (`docker compose logs -f api`).
`MAIL_PANEL_CLAVE` (opcional, en el `.env`) hace que la pantalla pida una clave.

## Limpieza de datos de prueba (antes de producción)
Script: `db/limpieza/limpiar-datos-de-prueba.sql` (no es una migración: `npm run migrate` no lo corre). Se pega entero en el SQL editor de
Ecodatos con el rol `postgres`. **Por defecto termina en `ROLLBACK`**: no borra nada y muestra una tabla «antes → después» para revisar;
para borrar de verdad se cambia la última línea a `commit;`. Es una sola transacción (si falla, no se borra nada).
- Borra: solicitudes y todo lo que cuelga (documentos, observaciones, historial, enlaces, sesiones, avisos), códigos de mail, órdenes de
  pago / pagos / comprobantes, y titulares, vínculos, objetos y certificados de los tres módulos. Reinicia la numeración.
- Conserva: `pagos.modulos` (config), `pagos.tarifas`, `pagos.sistema_config`, `pagos.auditoria`, `pagos._migraciones`, los catálogos
  (`cons_tipos`, `res_tipos`, `tipos_fito_domi`) y las filas de `fitosanitarios_domisanitarios` que cargó Ecodatos (`titular_id` nulo).
- **No borra los archivos**: vaciar a mano los buckets `fitosanitarios`, `consultores` y `reservas` desde Studio (`/studio/`).
- Hacer backup antes (el comando `pg_dump` está en el encabezado del script).
- Los certificados tienen un trigger que impide borrarlos: el script lo desactiva solo dentro de la transacción.
- Probado en la base local: el ensayo (`rollback`) no toca datos ni numeración, y el borrado real (`commit`) funcionó en una copia.
  Las secuencias se reinician con `ALTER SEQUENCE … RESTART`, que se deshace con el rollback; `setval()` NO se deshace.
- Si en producción se agrega una tabla nueva a un módulo, sumarla a este script.

## Ojo
- **Modo prueba = inseguro**: cualquiera que llegue al server puede emitir certificados sin pagar y **leer los códigos de
  verificación y enlaces de acceso de todos los mails** (o sea, entrar a cualquier solicitud). Solo datos de prueba; usar
  `MAIL_PANEL_CLAVE` si el dominio es accesible desde internet. CORS queda abierto. Estado del sistema no avisa en este modo.
- Los certificados del modo prueba son reales en la base de Ecodatos: usar datos ficticios y limpiarlos después.
- **Producción real** exige `PAYMENT_PROVIDER=macroclick` con la cuenta de cada módulo completa en el `.env` (la API **no arranca** si falta algún dato: ver `docs/pasarelas.md`),
  mail real (`GMAIL_*` o `MS_*`) y levantar sin `docker-compose.prueba.yml`.
- Si se sirve por HTTP las cookies van sin `Secure`; con el dominio por HTTPS, `WEB_URL=https://…` las marca `Secure`/`__Host-`.
