#!/usr/bin/env bash
# Publica o site de Finanças no servidor da Oracle (Dokploy + Traefik já instalados).
#
# Uso (na raiz do repositório, com .env.local contendo VITE_SUPABASE_*):
#   SSH_KEY=~/minha-chave.key deploy/oracle/deploy.sh
#
# O que faz:
#   1. gera o build estático (dist/)
#   2. copia para /srv/financas no servidor
#   3. cria (na 1ª vez) um serviço nginx:alpine de 32 MB na rede do Dokploy
#   4. instala a rota do Traefik com HTTPS automático (Let's Encrypt)
# Não mexe nos outros apps do servidor.
set -euo pipefail

SERVER="${SERVER:-ubuntu@167.126.13.247}"
SSH_KEY="${SSH_KEY:?defina SSH_KEY com o caminho da chave}"
HOST="${HOST:-financas-167-126-13-247.sslip.io}"
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes "$SERVER")
DIR="$(cd "$(dirname "$0")" && pwd)"

echo "→ build"
npm run build-only

echo "→ enviando arquivos"
tar -C dist -czf - . | "${SSH[@]}" 'sudo mkdir -p /srv/financas/html.new && sudo tar -xzf - -C /srv/financas/html.new'
"${SSH[@]}" 'sudo rm -rf /srv/financas/html.old; [ -d /srv/financas/html ] && sudo mv /srv/financas/html /srv/financas/html.old; sudo mv /srv/financas/html.new /srv/financas/html'
"${SSH[@]}" 'sudo tee /srv/financas/nginx.conf >/dev/null' <"$DIR/nginx.conf"

echo "→ serviço nginx"
"${SSH[@]}" 'if sudo docker service inspect financas-web >/dev/null 2>&1; then
  sudo docker service update --force --quiet financas-web >/dev/null
else
  sudo docker service create --quiet --name financas-web --network dokploy-network \
    --limit-memory 32M --reserve-memory 8M \
    --mount type=bind,src=/srv/financas/html,dst=/usr/share/nginx/html,readonly \
    --mount type=bind,src=/srv/financas/nginx.conf,dst=/etc/nginx/conf.d/default.conf,readonly \
    nginx:alpine >/dev/null
fi'

echo "→ rota do Traefik ($HOST)"
sed "s/__HOST__/$HOST/g" "$DIR/traefik.yml" | "${SSH[@]}" 'sudo tee /etc/dokploy/traefik/dynamic/financas-web.yml >/dev/null'

echo "✓ https://$HOST/financas"
