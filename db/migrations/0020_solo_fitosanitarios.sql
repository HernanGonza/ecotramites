-- Solo fitosanitarios está listo para mostrarse; consultores y reservas privadas quedan en prueba.
-- Se pueden volver a activar desde la pantalla de administración del sistema.
update pagos.modulos set activo = false where slug in ('consultores', 'reservas');
