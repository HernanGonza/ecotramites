-- Modificación de un certificado vigente (agregar drones, acreditar el curso de operario). Es una solicitud más, de tipo
-- 'modificacion', que siempre revisa un técnico y que, al aprobarse, emite un certificado nuevo SIN tasa: reemplaza al
-- anterior y conserva su vencimiento (el certificado nuevo apunta al anterior con `renovado_de`, igual que una renovación).
alter table pagos.fito_solicitudes drop constraint fito_solicitudes_tipo_solicitud_check;
alter table pagos.fito_solicitudes add constraint fito_solicitudes_tipo_solicitud_check
  check (tipo_solicitud in ('alta', 'renovacion', 'modificacion'));

alter table pagos.fito_solicitudes add column modifica_certificado_id uuid;
alter table pagos.fito_solicitudes add constraint fito_solicitudes_modificacion_ck
  check ((tipo_solicitud = 'modificacion') = (modifica_certificado_id is not null));

create index fito_solicitudes_modifica_idx on pagos.fito_solicitudes (modifica_certificado_id) where modifica_certificado_id is not null;
-- Un certificado no puede tener dos modificaciones en curso a la vez.
create unique index fito_solicitudes_modificacion_en_curso_uq
  on pagos.fito_solicitudes (modifica_certificado_id)
  where modifica_certificado_id is not null and estado in ('borrador','enviada','en_revision','observada','aprobada','pagada');

-- El certificado que sale de una modificación apunta al anterior (`renovado_de`) y se marca acá; el anterior queda en el
-- historial como "reemplazado" (no se toca: los certificados son inmutables).
alter table public.fito_certificados add column es_modificacion boolean not null default false;
