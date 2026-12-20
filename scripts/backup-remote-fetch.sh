#!/usr/bin/env bash
# Récupère une sauvegarde depuis le stockage hors serveur (Scaleway…) pour la restaurer — à lancer SUR le serveur.
#   bash /opt/manaresto/scripts/backup-remote-fetch.sh            → liste les sauvegardes distantes (les plus récentes en dernier)
#   bash /opt/manaresto/scripts/backup-remote-fetch.sh <fichier>  → la télécharge dans /var/backups/manaresto
# Ensuite : bash /opt/manaresto/scripts/db-restore.sh /var/backups/manaresto/<fichier>
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/var/backups/manaresto}"
if [ -f .env ]; then set -a; . ./.env; set +a; fi
. scripts/backup-remote-lib.sh
[ -n "${BACKUP_REMOTE:-}" ] || { echo "✗ Aucun stockage hors serveur configuré (SCW_ACCESS_KEY / SCW_SECRET_KEY ou BACKUP_REMOTE dans .env)"; exit 1; }
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"

NAME="${1:-}"
if [ -z "$NAME" ]; then
  echo "Sauvegardes dans $BACKUP_REMOTE :"
  rclone_run ro lsf "$BACKUP_REMOTE" --max-depth 1 --include "manaresto-*" --format "tsp" --separator "  " | sort | tail -n "${LIST:-30}"
  exit 0
fi
case "$NAME" in manaresto-*.sql.gz|manaresto-*.sql.gz.enc) ;; *) echo "✗ Nom de sauvegarde inattendu : $NAME"; exit 1 ;; esac
rclone_run rw copyto "$BACKUP_REMOTE/$NAME" "/data/$NAME" --retries 5
[ -s "$BACKUP_DIR/$NAME" ] || { echo "✗ Sauvegarde introuvable dans $BACKUP_REMOTE : $NAME"; exit 1; }
echo "✓ Téléchargée → $BACKUP_DIR/$NAME ($(du -h "$BACKUP_DIR/$NAME" | cut -f1))"
echo "  Restaurer : bash scripts/db-restore.sh $BACKUP_DIR/$NAME"
