#!/usr/bin/env bash
# Sauvegarde de la base Postgres, trois fois par jour (3 h, 11 h et 19 h, heure de Tahiti).
# Planifiée par le déploiement (crontab du serveur, en UTC) : 0 5,13,21 * * * /opt/manaresto/scripts/db-backup.sh
set -euo pipefail
# Sauvegardes lisibles par l'administrateur seul (elles contiennent toute la base)
umask 077

cd "$(dirname "$0")/.."

# Un échec, quel qu'il soit, prévient par e-mail (scripts/backup-alert.sh) : le script se relance lui-même
# en gardant sa sortie, et envoie la fin du journal si l'exécution se termine en erreur. NO_ALERT=1 : sans e-mail.
if [ -z "${BACKUP_INNER:-}" ]; then
  RUN_LOG=$(mktemp); trap 'rm -f "$RUN_LOG"' EXIT
  STATUS=0
  BACKUP_INNER=1 bash scripts/db-backup.sh 2>&1 | tee "$RUN_LOG" || STATUS=${PIPESTATUS[0]}
  if [ "$STATUS" -ne 0 ] && [ -z "${NO_ALERT:-}" ]; then
    bash scripts/backup-alert.sh "$RUN_LOG" || true
  fi
  exit "$STATUS"
fi

BACKUP_DIR="${BACKUP_DIR:-/var/backups/manaresto}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP=$(date -u +%Y%m%d-%H%M%S)
FILE="$BACKUP_DIR/manaresto-$TIMESTAMP.sql.gz"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
# Un dump interrompu ne doit jamais laisser un fichier tronqué qui ressemble à une sauvegarde valide
trap 'rm -f "$FILE"' ERR

# Dump via le container (utilisateur/base lus depuis .env si présent)
if [ -f .env ]; then set -a; . ./.env; set +a; fi
PG_USER="${POSTGRES_USER:-manaresto}"; PG_DB="${POSTGRES_DB:-manaresto}"
. scripts/backup-remote-lib.sh
if [ -n "${BACKUP_PASSPHRASE:-}" ]; then
  # Sauvegarde chiffrée (AES-256, mot de passe dans BACKUP_PASSPHRASE)
  FILE="$FILE.enc"
  docker exec "${APP_NAME:-manaresto}-db" pg_dump -U "$PG_USER" "$PG_DB" | gzip | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE -out "$FILE"
else
  docker exec "${APP_NAME:-manaresto}-db" pg_dump -U "$PG_USER" "$PG_DB" | gzip > "$FILE"
fi

# Vérification : archive lisible et non vide
if [ -z "${BACKUP_PASSPHRASE:-}" ]; then gzip -t "$FILE"; fi
[ "$(wc -c < "$FILE")" -gt 1000 ] || { echo "✗ Sauvegarde anormalement petite : $FILE"; rm -f "$FILE"; exit 1; }
echo "✓ Backup → $FILE ($(du -h "$FILE" | cut -f1))"
trap - ERR # la sauvegarde locale est valide : plus rien ne doit la supprimer

# Copie hors du serveur : si le serveur est perdu, les sauvegardes ne le sont pas.
# Scaleway : clés SCW_ACCESS_KEY / SCW_SECRET_KEY dans .env (scripts/backup-scaleway-setup.sh, depuis le Mac) → bucket « manaresto ».
# Autre stockage : BACKUP_REMOTE (ex. « b2:manaresto-sauvegardes ») configuré une fois avec scripts/backup-remote-setup.sh.
# Les sauvegardes contiennent les données des clients des restaurants : elles ne quittent le serveur que chiffrées.
if [ -n "${BACKUP_REMOTE:-}" ] && [ -z "${SKIP_REMOTE:-}" ]; then
  if [ -z "${BACKUP_PASSPHRASE:-}" ]; then
    echo "✗ Copie hors serveur refusée : définissez BACKUP_PASSPHRASE dans .env pour chiffrer les sauvegardes"; exit 1
  fi
  rclone_run ro copyto "/data/$(basename "$FILE")" "$BACKUP_REMOTE/$(basename "$FILE")" --retries 5 \
    || { echo "✗ Copie hors serveur échouée (la sauvegarde locale est conservée : $FILE)"; exit 1; }
  echo "✓ Copie hors serveur → $BACKUP_REMOTE"
  # Côté distant, conservation plus longue qu'en local (seuls les fichiers de sauvegarde de ce dossier, jamais ses sous-dossiers)
  rclone_run ro delete "$BACKUP_REMOTE" --max-depth 1 --min-age "${REMOTE_RETENTION_DAYS:-90}d" --include "manaresto-*" >/dev/null 2>&1 || true
fi

# Nettoyer les anciens backups
find "$BACKUP_DIR" \( -name "manaresto-*.sql.gz" -o -name "manaresto-*.sql.gz.enc" \) -mtime +$RETENTION_DAYS -delete
echo "✓ Nettoyage des backups > $RETENTION_DAYS jours"
