#!/bin/sh
# Cenários de aceite da loja B2C em um banco separado (encantos_teste), com uma InfinitePay de mentira.
# Não toca no banco de demonstração. Uso: sh scripts/teste-loja.sh   (com a pilha do docker-compose no ar)
set -eu
cd "$(dirname "$0")/../services/api"

BANCO=encantos_teste
IMG=$(docker inspect -f '{{.Image}}' encantos-api)
NET=$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' encantos-api)
URL_BANCO="postgresql://erp_user:erp_password@postgres:5432/$BANCO"

limpar() {
  docker rm -f encantos-api-teste encantos-teste-runner >/dev/null 2>&1 || true
  docker exec encantos-postgres psql -U erp_user -d postgres -q -c "DROP DATABASE IF EXISTS $BANCO WITH (FORCE)" >/dev/null
}
trap limpar EXIT
limpar

docker exec encantos-postgres psql -U erp_user -d postgres -q -c "CREATE DATABASE $BANCO"
docker exec encantos-postgres sh -c "for f in /docker-entrypoint-initdb.d/*.sql; do psql -U erp_user -d $BANCO -q -v ON_ERROR_STOP=1 -f \$f >/dev/null || exit 1; done"

# API de teste: mesmo código da pasta, apontando para o banco de teste e para o provedor falso do executor dos testes.
docker create --name encantos-api-teste --network "$NET" \
  -e DATABASE_URL="$URL_BANCO" -e JWT_SECRET=teste -e SEED_DEMO=true -e LOJA_MODO_DEMO=true -e AVISOS_INTERVALO_MIN=0 \
  -e INFINITEPAY_HANDLE=lojateste -e INFINITEPAY_API_URL=http://encantos-teste-runner:4010 "$IMG" node src/server.js >/dev/null
docker cp src encantos-api-teste:/app/ >/dev/null
docker start encantos-api-teste >/dev/null

docker create --name encantos-teste-runner --network "$NET" \
  -e API_URL=http://encantos-api-teste:4000 -e FAKE_PORT=4010 -e DATABASE_URL="$URL_BANCO" "$IMG" \
  sh -c 'for i in $(seq 1 40); do wget -qO- $API_URL/health >/dev/null 2>&1 && break; sleep 0.5; done; node --test test/loja.api.test.js' >/dev/null
docker cp test encantos-teste-runner:/app/test >/dev/null
docker cp src encantos-teste-runner:/app/ >/dev/null
RC=0
docker start -a encantos-teste-runner || RC=$?
if [ "$RC" != 0 ]; then echo '--- log da API de teste ---'; docker logs --tail 40 encantos-api-teste; fi
exit $RC
