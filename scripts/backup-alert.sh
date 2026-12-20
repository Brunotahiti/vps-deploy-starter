#!/usr/bin/env bash
# Prévient par e-mail qu'une sauvegarde a échoué — appelé par db-backup.sh, sur le serveur.
#   bash scripts/backup-alert.sh <journal de l'exécution>   → envoie l'alerte avec la fin du journal
#   bash scripts/backup-alert.sh --test                     → envoie un e-mail d'essai
# Destinataires : BACKUP_ALERT_EMAILS dans .env (plusieurs adresses séparées par des virgules),
# sinon PLATFORM_NOTIFY_EMAILS, sinon PLATFORM_ADMIN_EMAILS, sinon contact@manaresto.com (comme les alertes de l'application). Envoi par le relais SMTP de l'application (SMTP_*).
# L'envoi passe par curl, sans l'application : une alerte part même si les conteneurs sont arrêtés.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi

TO="${BACKUP_ALERT_EMAILS:-${PLATFORM_NOTIFY_EMAILS:-${PLATFORM_ADMIN_EMAILS:-contact@manaresto.com}}}"
[ -n "$TO" ] || { echo "✗ Alerte non envoyée : aucun destinataire (BACKUP_ALERT_EMAILS dans .env)"; exit 1; }
[ -n "${SMTP_HOST:-}" ] || { echo "✗ Alerte non envoyée : envoi d'e-mails non configuré (SMTP_* dans .env)"; exit 1; }
command -v curl >/dev/null 2>&1 || { echo "✗ Alerte non envoyée : curl absent du serveur"; exit 1; }

addr() { printf '%s' "$1" | sed -E 's/.*<([^>]+)>.*/\1/' | tr -d ' "'; } # « Nom <adresse> » → adresse
FROM="${SMTP_FROM:-${SMTP_USER:-}}"
FROM_ADDR=$(addr "$FROM")
PORT="${SMTP_PORT:-587}"
if [ "${SMTP_SECURE:-}" = "true" ] || [ "$PORT" = "465" ]; then URL="smtps://$SMTP_HOST:$PORT"; else URL="smtp://$SMTP_HOST:$PORT"; fi
HOST_NAME="${PUBLIC_HOST:-$(hostname)}"
WHEN=$(TZ=Pacific/Tahiti date '+%d/%m/%Y à %H:%M (heure de Tahiti)')

if [ "${1:-}" = "--test" ]; then
  SUBJECT="ManaResto : essai de l'alerte de sauvegarde"
  BODY="Ceci est un essai : les alertes de sauvegarde de $HOST_NAME arrivent bien à cette adresse.
Envoyé le $WHEN."
else
  LOG="${1:-}"
  SUBJECT="ManaResto : ÉCHEC d'une sauvegarde ($HOST_NAME)"
  BODY="Une sauvegarde de la base de $HOST_NAME a échoué le $WHEN.

Fin du journal de cette sauvegarde :
----------------------------------------
$( [ -n "$LOG" ] && [ -f "$LOG" ] && tail -n 25 "$LOG" | cut -c1-400 || echo '(journal indisponible)')
----------------------------------------
Les sauvegardes précédentes ne sont pas touchées. Journal complet sur le serveur : /var/log/manaresto-backup.log
Relancer à la main : bash /opt/manaresto/scripts/db-backup.sh"
fi

MSG=$(mktemp); trap 'rm -f "$MSG"' EXIT
{
  printf 'From: %s\r\nTo: %s\r\n' "$FROM" "$TO"
  printf 'Subject: =?UTF-8?B?%s?=\r\n' "$(printf '%s' "$SUBJECT" | base64 | tr -d '\n')"
  printf 'Date: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n' "$(LC_ALL=C date -R)"
  printf '%s\n' "$BODY" | sed 's/$/\r/'
} > "$MSG"

# Identifiants et destinataires passent par l'entrée standard de curl (fichier de configuration), jamais par la ligne de commande
esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
{
  printf 'url = "%s"\nssl-reqd\nmail-from = "%s"\nupload-file = "%s"\nsilent\nshow-error\nmax-time = 60\n' "$URL" "$(esc "$FROM_ADDR")" "$MSG"
  [ -z "${SMTP_USER:-}" ] || printf 'user = "%s:%s"\n' "$(esc "$SMTP_USER")" "$(esc "${SMTP_PASS:-}")"
  IFS=','; for r in $TO; do r=$(addr "$r"); [ -z "$r" ] || printf 'mail-rcpt = "%s"\n' "$(esc "$r")"; done
} | curl -K - || { echo "✗ Alerte non envoyée : le relais SMTP a refusé l'envoi"; exit 1; }
echo "✓ Alerte envoyée à $TO"
