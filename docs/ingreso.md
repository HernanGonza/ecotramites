# Ingreso del personal

Un solo ingreso (`/pagos/tecnicos/login`) para técnicos, Recaudaciones y administración. Adentro, cada persona ve las
tarjetas que le corresponden según Ecodatos:

| Ve | Quién |
|---|---|
| Panel de un trámite | tiene el formulario o el área del trámite (`es_editor` define si actúa) |
| Recaudaciones | área `recaudaciones` |
| Administración del sistema y todo lo demás | rol `admin` o `superadmin` |

Se entra de dos formas: con el usuario y contraseña de Ecodatos, o desde **ECOportal** (tarjeta `ecotramites`).

## Activar el ingreso por ECOportal
1. Migración 0023 (la corre sola el servicio `migrate`).
2. `.env`: `PORTAL_URL=https://ecoportal.ecologia.misiones.gob.ar`, `SSO_AUDIENCE=ecotramites` (ver `.env.example`) y las claves de
   Supabase (`SUPABASE_URL`, `SUPABASE_INTERNAL_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`).
3. En el portal, cargar el sistema `ecotramites` (`url_login` = `<sitio>/pagos/api/portal/sso/login`,
   `url_acceso` = `<sitio>/pagos/api/portal/sso/acceso`, `siempre_visible=false`, sin `rol_base`) y agregar el origen a
   `FORM_ACTION_ORIGINS`.
4. El portal pregunta a ECOtrámites si el correo tiene acceso; ECOtrámites lo busca entre las cuentas de Ecodatos (API de
   administración de Supabase Auth, `core/ecodatos.ts`). Sin usuario, con la cuenta suspendida o con más de uno con ese correo,
   no hay tarjeta. El correo del portal tiene que ser el de Ecodatos.
5. `LOGIN_ECODATOS=false` deja solo el portal.

## De dónde salen los permisos
La base de ECOtrámites es propia; **los usuarios, roles, áreas y formularios se leen de Ecodatos por la API de Supabase** con la
clave de servicio (`core/ecodatos.ts`: `/auth/v1/admin/users` y `/rest/v1/<tabla>`), con un caché de 1 minuto. Se administran
allá. Hay que crear en Ecodatos, a mano, el área `recaudaciones` y asignar a las personas (la migración 0016 ya no puede
hacerlo: la base no es la suya). Los buckets de documentos se crean solos al arrancar la API (`asegurarBuckets`).

La sesión abierta desde el portal dura 8 horas; quitar un permiso en Ecodatos rige en menos de un minuto.
