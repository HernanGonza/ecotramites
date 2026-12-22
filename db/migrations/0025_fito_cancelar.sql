-- La persona puede cancelar una solicitud que no va a terminar. Queda en la base (con su historial),
-- pero deja de estar en curso: no admite enlace, no cuenta como borrador y no traba una renovación.
alter table pagos.fito_solicitudes drop constraint fito_solicitudes_estado_check;
alter table pagos.fito_solicitudes add constraint fito_solicitudes_estado_check
  check (estado in ('borrador','enviada','en_revision','observada','aprobada','pagada','emitida','rechazada','vencida','cancelada'));
