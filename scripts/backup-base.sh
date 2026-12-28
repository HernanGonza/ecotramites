#!/usr/bin/env bash
# Backup diario de la base de ECOtrámites (Postgres del compose) al NAS, por SSH con clave.
#   1) pg_dump en formato custom (ya comprimido) de la base `pagos`
#   2) se comprueba que el volcado se pueda leer (pg_restore --list)
#   3) se copia al NAS a un archivo .tmp, se compara el tamaño y recién ahí se renombra
#   4) en el NAS quedan las últimas $COPIAS copias (por cantidad, no por fecha: si los backups se cortan, no se borra nada)
# Sale con código 1 ante cualquier falla. Corre en la VM, con el usuario que usa docker, desde el cron (ver docs/backup.md).
set -Eeuo pipefail

cd "$(dirname "$0")/.."   # raíz del repo: ahí está el .env con COMPOSE_FILE

NAS_USUARIO="${NAS_USUARIO:-bkp-ecotramites}"
NAS_HOST="${NAS_HOST:-10.0.0.155}"
NAS_DIR="${NAS_DIR:-/share/backups-ecotramites/base}"
CLAVE="${CLAVE:-$HOME/.ssh/nas_backup}"
COPIAS="${COPIAS:-30}"
BASE="${BASE:-pagos}"
LOCAL="${LOCAL:-/var/tmp/backup-ecotramites}"
MIN_BYTES=20000   # un volcado real pesa bastante más: menos que esto es un volcado vacío o cortado

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
falla() { log "ERROR: $*"; exit 1; }
trap 'falla "falló la línea $LINENO"' ERR

exec 9>"$HOME/.backup-ecotramites.lock"
flock -n 9 || falla "ya hay otro backup en curso"

SSH=(ssh -i "$CLAVE" -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes "$NAS_USUARIO@$NAS_HOST")
nombre="$BASE-$(date +%F_%H%M).dump"
mkdir -p "$LOCAL"
archivo="$LOCAL/$nombre"

log "Volcando la base $BASE …"
docker compose exec -T db pg_dump -U postgres -Fc "$BASE" > "$archivo.parcial"
tam=$(wc -c < "$archivo.parcial")
[ "$tam" -ge "$MIN_BYTES" ] || falla "el volcado pesa $tam bytes: demasiado chico, no se usa"
docker compose exec -T db pg_restore --list < "$archivo.parcial" > /dev/null || falla "el volcado no se puede leer (pg_restore --list)"
mv "$archivo.parcial" "$archivo"
log "Volcado listo: $nombre ($tam bytes)"

log "Copiando al NAS $NAS_HOST:$NAS_DIR …"
"${SSH[@]}" "mkdir -p '$NAS_DIR' && cat > '$NAS_DIR/$nombre.tmp'" < "$archivo"
remoto=$("${SSH[@]}" "wc -c < '$NAS_DIR/$nombre.tmp'" | tr -d '[:space:]')
[ "$remoto" = "$tam" ] || { "${SSH[@]}" "rm -f '$NAS_DIR/$nombre.tmp'" || true; falla "en el NAS quedó de $remoto bytes y el original es de $tam"; }
"${SSH[@]}" "mv '$NAS_DIR/$nombre.tmp' '$NAS_DIR/$nombre'"
log "Copia verificada en el NAS: $NAS_DIR/$nombre"

# Rotación: se conservan las últimas $COPIAS copias.
"${SSH[@]}" "cd '$NAS_DIR' && ls -1t pagos-*.dump 2>/dev/null | tail -n +$((COPIAS + 1)) | while read -r f; do rm -f \"\$f\"; done; rm -f *.tmp 2>/dev/null; true"
cantidad=$("${SSH[@]}" "ls -1 '$NAS_DIR'/pagos-*.dump 2>/dev/null | wc -l" | tr -d '[:space:]')
log "En el NAS hay $cantidad copias (se guardan hasta $COPIAS)."

# Local: se borra el volcado de hoy (ya está en el NAS) y cualquier resto de más de 3 días.
rm -f "$archivo"
find "$LOCAL" -type f -mtime +3 -delete 2>/dev/null || true
log "Backup terminado."
