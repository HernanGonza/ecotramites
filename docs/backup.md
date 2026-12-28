# Backup de la base (VM → NAS)

La base de ECOtrámites es el Postgres del compose (servicio `db`, volumen `pagos_pgdata`). Todas las noches la VM la vuelca y la copia al NAS QNAP.

- **Script:** `scripts/backup-base.sh` (corre en la VM, desde la carpeta del repo).
- **Destino:** `bkp-ecotramites@10.0.0.155:/share/backups-ecotramites/base/`, archivos `pagos-AAAA-MM-DD_HHMM.dump`.
- **Retención:** las últimas 30 copias (por cantidad: si los backups se cortan, no se borra nada).
- **Acceso:** clave SSH `~/.ssh/nas_backup` de la VM (sin contraseña). El usuario del NAS pertenece al grupo de administradores.
- **Qué NO incluye:** el `.env` de la VM (tiene claves; se guarda aparte y cifrado) ni los documentos subidos (viven en el Storage de Ecodatos).

## Probarlo a mano
```
cd ~/ecotramites
chmod +x scripts/backup-base.sh
./scripts/backup-base.sh
```
Tiene que terminar con `Backup terminado.` y en el NAS tiene que aparecer el `.dump`:
`ssh -i ~/.ssh/nas_backup bkp-ecotramites@10.0.0.155 "ls -la /share/backups-ecotramites/base"`

## Cron (todas las noches a las 02:30)
`crontab -e` con el usuario que usa docker (`ecotramitesadmin`) y agregar:
```
30 2 * * * /home/ecotramitesadmin/ecotramites/scripts/backup-base.sh >> /home/ecotramitesadmin/backup-ecotramites.log 2>&1
```
Revisar de vez en cuando: `tail -20 ~/backup-ecotramites.log` (cada corrida deja una línea `Backup terminado.` o un `ERROR:`).

## Probar la restauración (hacerlo una vez, y de vez en cuando)
Un backup que nunca se restauró no está probado. Esto restaura en una base temporal, sin tocar la real:
```
cd ~/ecotramites
ULTIMO=$(ssh -i ~/.ssh/nas_backup bkp-ecotramites@10.0.0.155 "ls -1t /share/backups-ecotramites/base/pagos-*.dump | head -1")
ssh -i ~/.ssh/nas_backup bkp-ecotramites@10.0.0.155 "cat $ULTIMO" > /var/tmp/restauracion.dump
docker compose exec -T db psql -U postgres -c "create database restauracion_prueba"
docker compose exec -T db pg_restore -U postgres -d restauracion_prueba --no-owner < /var/tmp/restauracion.dump
docker compose exec -T db psql -U postgres -d restauracion_prueba -c "select count(*) from pagos.ordenes_pago"
docker compose exec -T db psql -U postgres -c "drop database restauracion_prueba"
rm /var/tmp/restauracion.dump
```
El `count(*)` tiene que dar lo mismo (o parecido) que en la base real.

## Restaurar de verdad (si se pierde la base)
1. Levantar `db` con un volumen nuevo: `docker compose up -d db`.
2. Crear la base y restaurar: `docker compose exec -T db psql -U postgres -c "create database pagos"` y después `docker compose exec -T db pg_restore -U postgres -d pagos --no-owner < archivo.dump`.
3. `docker compose up -d` (el servicio `migrate` recrea el rol `botonera` y fija su contraseña).
