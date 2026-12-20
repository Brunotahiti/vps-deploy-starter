#!/usr/bin/env bash
# Destination des copies de sauvegarde hors du serveur — fichier inclus par db-backup.sh et backup-remote-fetch.sh.
# Scaleway Object Storage se règle par quatre lignes du .env, sans assistant :
#   SCW_ACCESS_KEY, SCW_SECRET_KEY (clé d'API Scaleway), SCW_BUCKET (défaut : manaresto), SCW_REGION (défaut : fr-par).
# Les sauvegardes vont alors dans <bucket>/sauvegardes-base. Tout autre stockage : BACKUP_REMOTE + scripts/backup-remote-setup.sh.
RCLONE_ENV=()
if [ -n "${SCW_ACCESS_KEY:-}" ] && [ -n "${SCW_SECRET_KEY:-}" ]; then
  export RCLONE_CONFIG_SCALEWAY_TYPE=s3
  export RCLONE_CONFIG_SCALEWAY_PROVIDER="${SCW_S3_PROVIDER:-Scaleway}" # autre valeur : seulement pour les essais sur un faux stockage
  export RCLONE_CONFIG_SCALEWAY_ACCESS_KEY_ID="$SCW_ACCESS_KEY"
  export RCLONE_CONFIG_SCALEWAY_SECRET_ACCESS_KEY="$SCW_SECRET_KEY"
  export RCLONE_CONFIG_SCALEWAY_REGION="${SCW_REGION:-fr-par}"
  export RCLONE_CONFIG_SCALEWAY_ENDPOINT="${SCW_ENDPOINT:-https://s3.${SCW_REGION:-fr-par}.scw.cloud}"
  # Le bucket existe déjà : rclone n'a ni à le vérifier ni à le créer (une clé limitée à ce bucket suffit)
  export RCLONE_CONFIG_SCALEWAY_NO_CHECK_BUCKET=true
  # Les clés passent au conteneur par l'environnement (« -e NOM » sans valeur) : jamais sur la ligne de commande
  for v in TYPE PROVIDER ACCESS_KEY_ID SECRET_ACCESS_KEY REGION ENDPOINT NO_CHECK_BUCKET; do RCLONE_ENV+=(-e "RCLONE_CONFIG_SCALEWAY_$v"); done
  BACKUP_REMOTE="${BACKUP_REMOTE:-scaleway:${SCW_BUCKET:-manaresto}/sauvegardes-base}"
fi

# rclone tourne dans Docker (rien à installer). $1 = mode du dossier des sauvegardes (ro | rw), la suite = arguments rclone.
rclone_run() {
  local mode="$1"; shift
  docker run --rm ${RCLONE_DOCKER_OPTS:-} ${RCLONE_ENV[@]+"${RCLONE_ENV[@]}"} -v "$BACKUP_DIR:/data:$mode" -v "${RCLONE_CONFIG_DIR:-/root/.config/rclone}:/config/rclone" "${RCLONE_IMAGE:-rclone/rclone:1}" "$@"
}
