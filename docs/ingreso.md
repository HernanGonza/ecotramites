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
1. Migración 0023.
2. `.env`: `PORTAL_URL=https://ecoportal.ecologia.misiones.gob.ar` (ver `.env.example`).
3. En el portal, cargar el sistema `ecotramites` (`url_login` = `<sitio>/pagos/api/portal/sso/login`,
   `url_acceso` = `<sitio>/pagos/api/portal/sso/acceso`, `siempre_visible=false`, sin `rol_base`) y agregar el origen a
   `FORM_ACTION_ORIGINS`.
4. El portal pregunta a ECOtrámites si el correo tiene acceso; ECOtrámites lo busca en `auth.users` de Ecodatos. Sin
   usuario, o con más de uno con ese correo, no hay tarjeta. El correo del portal tiene que ser el de Ecodatos.
5. `LOGIN_ECODATOS=false` deja solo el portal.

La sesión abierta desde el portal dura 8 horas; quitar un permiso en Ecodatos rige en menos de un minuto.
