#!/usr/bin/env bash
# Branche les sauvegardes de ManaResto sur un bucket Scaleway Object Storage — à lancer UNE fois, depuis le Mac.
# Usage : bash scripts/backup-scaleway-setup.sh
# Demande la clé d'API Scaleway (console Scaleway → IAM → Clés d'API ; droits Object Storage sur le bucket),
# l'écrit dans le .env du serveur, crée la phrase de chiffrement si elle manque, puis lance une sauvegarde d'essai.
# Les clés ne passent ni par la ligne de commande ni par l'historique du terminal.
set -euo pipefail

VPS_HOST="${VPS_HOST:-187.127.105.242}"
VPS_USER="${VPS_USER:-root}"
VPS_PATH="${VPS_PATH:-/opt/manaresto}"
KEY="${KEY:-$HOME/.ssh/manaresto_vps}"
SCW_BUCKET="${SCW_BUCKET:-manaresto}"
SCW_REGION="${SCW_REGION:-fr-par}"

echo "Bucket Scaleway : $SCW_BUCKET (région $SCW_REGION) — pour une autre région : SCW_REGION=nl-ams bash scripts/backup-scaleway-setup.sh"
read -r -p "Clé d'accès Scaleway (commence par SCW) : " ACCESS
read -r -s -p "Clé secrète Scaleway (saisie masquée) : " SECRET; echo
case "$ACCESS$SECRET" in *[!A-Za-z0-9-]*|"") echo "✗ Clés vides ou inattendues (lettres, chiffres et tirets seulement)"; exit 1 ;; esac
[ -n "$ACCESS" ] && [ -n "$SECRET" ] || { echo "✗ Les deux clés sont nécessaires"; exit 1; }

# Les valeurs voyagent par l'entrée standard de la connexion SSH (chiffrée), pas dans la commande
printf '%s\n%s\n%s\n%s\n' "$ACCESS" "$SECRET" "$SCW_BUCKET" "$SCW_REGION" | ssh -i "$KEY" "$VPS_USER@$VPS_HOST" "VPS_PATH='$VPS_PATH' bash -c '
  set -euo pipefail
  umask 077
  cd \"\$VPS_PATH\"
  read -r A; read -r S; read -r B; read -r R
  touch .env
  sed -i \"/^SCW_ACCESS_KEY=/d; /^SCW_SECRET_KEY=/d; /^SCW_BUCKET=/d; /^SCW_REGION=/d\" .env
  printf \"\nSCW_ACCESS_KEY=%s\nSCW_SECRET_KEY=%s\nSCW_BUCKET=%s\nSCW_REGION=%s\n\" \"\$A\" \"\$S\" \"\$B\" \"\$R\" >> .env
  if ! grep -q \"^BACKUP_PASSPHRASE=.\\+\" .env; then
    P=\$(openssl rand -base64 36 | tr -d \"\\n=+/\")
    sed -i \"/^BACKUP_PASSPHRASE=/d\" .env
    printf \"BACKUP_PASSPHRASE=%s\n\" \"\$P\" >> .env
    echo \"\"
    echo \"⚠️  Phrase de chiffrement créée. NOTEZ-LA dans votre gestionnaire de mots de passe :\"
    echo \"    \$P\"
    echo \"    Sans elle, aucune sauvegarde de Scaleway ne pourra être restaurée si le serveur est perdu.\"
    echo \"\"
  fi
  echo \"→ Sauvegarde d essai…\"
  bash scripts/db-backup.sh < /dev/null
  echo \"→ Contenu du bucket :\"
  LIST=5 bash scripts/backup-remote-fetch.sh < /dev/null
'"
echo "✓ Sauvegardes branchées sur Scaleway : 3 fois par jour (3 h, 11 h et 19 h, heure de Tahiti), conservées 90 jours."
