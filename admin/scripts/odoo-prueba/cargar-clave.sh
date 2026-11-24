#!/usr/bin/env bash
# Guarda la clave de API de Odoo en .env (ignorado por git) SIN mostrarla.
# Pide el usuario (correo) y la clave con lectura silenciosa. Uso: bash cargar-clave.sh
set -euo pipefail
dir="$(cd "$(dirname "$0")" && pwd)"
umask 077
read -r -p "Correo (login) del usuario NovuChat API en Odoo: " usuario
read -r -s -p "Pega la clave de API (no se vera): " clave; echo
[ -n "$usuario" ] && [ -n "$clave" ] || { echo "Faltan datos"; exit 1; }
printf 'ODOO_URL=https://proyectoa-odoo.duckdns.org\nODOO_DB=ProyectoA-OdooDB\nODOO_USER=%s\nODOO_KEY=%s\n' "$usuario" "$clave" > "$dir/.env"
echo "Guardado en .env (permisos 600). Termina con ...${clave: -4}"
