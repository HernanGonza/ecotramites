# Despliegue en la VM propia (ecotramites.ecologia.misiones.gob.ar)

Reemplaza al despliegue de prueba dentro de la VM de Ecodatos (`docs/despliegue-docker.md`, que sigue explicando el modo prueba, la
bandeja de mails, la limpieza de datos y el diagnóstico de `TRUST_PROXY`). Las imágenes son las mismas, ya probadas allá.

## Rutas (sin prefijo, desde 2026-12-28)
Las URLs son `https://ecotramites.ecologia.misiones.gob.ar/` (botonera pública), `/tecnicos/`, `/recaudaciones/`, `/administracion/`,
`/mail/` (solo modo prueba) y `/api/`. El nginx del contenedor `web` redirige (301) las direcciones viejas `/pagos/...` a las nuevas;
es temporal y se saca cuando ya nadie las use (un POST, como el aviso del banco, no sobrevive a una redirección).

## Qué cambia respecto del esquema viejo
| | Viejo (VM de Ecodatos) | VM propia |
|---|---|---|
| Quien recibe | nginx de Ecodatos (`location ^~ /pagos/`) | nginx del contenedor `web`, publicado en el puerto 80 de la VM |
| Compose | `docker-compose.ecodatos.yml` | `docker-compose.vm.yml` |
| `.env` ejemplo | `.env.ecodatos.example` | `.env.ecotramites.example` |
| `WEB_URL` | `https://ecodatos…/pagos/publico` | `https://ecotramites.ecologia.misiones.gob.ar` (sin ruta) |
| Proxies de confianza | nginx Ecodatos + nginx pagos (2) | pfSense/HAProxy + nginx pagos (2, **medir**) |
| Mails | consola (modo prueba) | Microsoft 365 (`MS_*`, `MAIL_FROM`) |

## Antes de levantar (cosas que no se ven en el repo)
1. **pfSense**: dominio → puerto 80 de la VM (HTTPS en el pfSense). Que pase `X-Forwarded-Proto` y, si se puede, la IP del cliente en
   `X-Forwarded-For` (HAProxy: `option forwardfor`). Subir el tope de subida a 26 MB (documentos).
2. **Red de la VM → Ecodatos (10.0.0.231)**: puerto 8000 (Supabase interno, `SUPABASE_INTERNAL_URL`). Ya no hace falta el 5432: la base es propia.
   Probar con `curl http://10.0.0.231:8000/auth/v1/health`.
3. **CORS de Supabase en Ecodatos**: los fronts de los paneles inician sesión desde el navegador contra
   `https://ecodatos.ecologia.misiones.gob.ar` (`VITE_SUPABASE_URL`). Esa API tiene que aceptar el origen
   `https://ecotramites.ecologia.misiones.gob.ar`; si no, el login de los paneles falla con error de CORS. Verificarlo en el primer ingreso.
4. **Salida a internet de la VM**: `login.microsoftonline.com` y `graph.microsoft.com` (mail), y el banco (`*.asjservicios.com.ar` /
   `*.macroclickpago.com.ar`, según la cuenta). Entrada: el banco tiene que llegar al aviso (`/api/pagos/webhook/…`).
5. **Banco**: con el dominio fijo, cargar en el panel de cada cuenta la URL de aviso
   `https://ecotramites.ecologia.misiones.gob.ar/api/pagos/webhook/<CUENTA>/<token>` y la de retorno
   (`/pagar/retorno`). El token es `PAGOS_<CUENTA>_WEBHOOK_TOKEN` del `.env`.
6. **Migraciones**: las aplica solas el servicio `migrate` (ver la última sección). `select count(*) from pagos._migraciones;` debe dar 27. Referencia de las
   recientes: 0019 y 0022 (solicitud completa), 0020 (consultores y reservas apagados), 0021 (permisos de recaudación), 0023 (ECOportal),
   0025 (cancelar solicitud), 0024 (formularios definitivos de fitosanitarios: **antes** hay que limpiar las solicitudes de prueba con `db/limpieza/`).

## Correo: ecotramites@ecologia.misiones.gob.ar
La API ya envía por Microsoft Graph (`apps/api/src/core/correo.ts`). Pedir al administrador del tenant:
1. Un **registro de aplicación** en Entra ID con permiso de aplicación `Mail.Send` (Microsoft Graph) y consentimiento del administrador.
   Entregar: tenant ID, client ID y el secreto del cliente (**vence**: anotar la fecha; si caduca dejan de salir los códigos).
2. Una *Application Access Policy* de Exchange Online que limite esa aplicación **solo** al buzón ecotramites@ (sin ella `Mail.Send`
   permite enviar como cualquier casilla del tenant).
3. Cargar en el `.env`: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MAIL_FROM=ecotramites@ecologia.misiones.gob.ar`.
   Sin `MAIL_PROVIDER` (en producción la API no arranca con `consola` ni sin correo).
4. Probar: pedir el código de ingreso de un trámite con un Gmail y con una casilla del ministerio; revisar que no caiga en spam
   (SPF/DKIM del dominio los pone Microsoft 365).

## Pasos
1. En la VM: Docker + Compose, clonar el repo, `cp .env.ecotramites.example .env` y completarlo (`openssl rand -base64 48` para `VERIFICACION_SECRETO`).
2. `docker compose up -d --build` y mirar `docker compose logs -f api` (si falta algo, la API lo dice y no arranca).
3. Verificar: `https://ecotramites.ecologia.misiones.gob.ar/api/health`, `/`, e ingresar a `/tecnicos/`,
   `/recaudaciones/` y `/administracion/`.
4. `TRUST_PROXY`: medir en **Estado del sistema** (ver `docs/despliegue-docker.md`, sección "Verificar TRUST_PROXY").
5. Cron en el host (ver `docs/despliegue-docker.md` pto. 7): `docker compose exec -T api npm run tareas:diarias` una vez por día (corre las tareas de TODOS los módulos activos; sale con código 1 si alguno falla) y
   `docker compose exec -T api npm run pagos:conciliar` cada 15 minutos (sale con código 1 si el banco no responde).
6. Prueba de punta a punta con el sandbox: solicitud → aprobación → pagar → conciliación → certificado y mail.

## Retirar todo de la VM de Ecodatos (después de que la VM nueva ande)
No tocar nada de Ecodatos que no sea lo de ecotramites. En la VM de Ecodatos:
1. Sacar del `server { }` de `ecodatos/infra/nginx/nginx.conf` el bloque pegado de `docker/ecodatos-nginx-pagos.conf`
   (`location = /pagos` y `location ^~ /pagos/`), `nginx -t` y `nginx -s reload`.
2. En la carpeta del repo de ecotramites: `docker compose down --rmi local -v` (el `-v` borra el volumen `mail_buzon`, que solo tiene mails de prueba).
   Después `docker image prune` y borrar la carpeta del repo y su `.env`.
3. Confirmar que no quedan restos: `docker ps -a | grep pagos`, `docker network ls` (la red `supabase` es de Ecodatos: NO borrarla)
   y `grep -rn pagos ecodatos/infra/nginx/`.
4. Si hay certificados con QR ya emitidos que apunten a `ecodatos…/pagos/publico/pagar/<módulo>/verificar/…`, dejar antes una redirección 301 en el nginx de
   Ecodatos hacia el dominio nuevo; si solo hay datos de prueba, no hace falta.
5. La base y el Storage **no se tocan**: siguen siendo los de Ecodatos (`pagos.*` y las tablas de cada módulo). Los datos de prueba se
   limpian con `db/limpieza/limpiar-datos-de-prueba.sql` antes de abrir al público.

## Base de datos propia (Postgres en el compose)
Desde 2026-12 la base ya no es la de Ecodatos: `docker-compose.yml` trae el servicio `db` (Postgres 16, volumen `pagos_pgdata`) y el
servicio `migrate`, que corre solo en cada `docker compose up`: prepara las tablas de plataforma (`db/base-propia.sql`), aplica las
migraciones que falten y fija la contraseña del rol `botonera`. La API arranca recién cuando `migrate` termina bien.
- En el `.env` de la VM: `POSTGRES_PASSWORD` y `BOTONERA_DB_PASSWORD` (distintas, largas). `DATABASE_URL` la arma el compose.
- Primer arranque: `docker compose up -d --build` y mirar `docker compose logs migrate` (tienen que salir las 27 con ✔).
- Backup: `docker compose exec db pg_dump -U postgres pagos > pagos-$(date +%F).sql`. Restaurar: `psql -U postgres pagos < archivo.sql`.
- psql desde la VM: `docker compose exec db psql -U postgres pagos` (el puerto 5432 solo escucha en 127.0.0.1).
- Pendiente (se configura en el despliegue): login y permisos de empleados y Storage por la API de Supabase de Ecodatos, y el POST del
  registro a `fitosanitarios_domisanitarios`. Hasta entonces, en la VM no entra ningún técnico (las tablas de permisos están vacías).
