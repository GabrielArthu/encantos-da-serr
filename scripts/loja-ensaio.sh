#!/bin/sh
# Ensaio da loja em um banco separado (encantos_ensaio), para clicar à vontade sem sujar o banco de demonstração.
# Sobe uma segunda API na porta 4010 com o mesmo código e as mesmas variáveis da API principal, trocando só o banco.
# Uso: sh scripts/loja-ensaio.sh subir      -> abra http://localhost:3001/loja.html?api=4010
#      sh scripts/loja-ensaio.sh derrubar   -> remove a API de ensaio e apaga o banco de ensaio
set -eu
cd "$(dirname "$0")/../services/api"

BANCO=encantos_ensaio
NOME=encantos-api-ensaio
PORTA=${PORTA:-4010}

derrubar() {
  docker rm -f "$NOME" >/dev/null 2>&1 || true
  docker exec encantos-postgres psql -U erp_user -d postgres -q -c "DROP DATABASE IF EXISTS $BANCO WITH (FORCE)" >/dev/null
}

case "${1:-}" in
  subir)
    derrubar
    IMG=$(docker inspect -f '{{.Image}}' encantos-api)
    NET=$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' encantos-api)
    VARS=$(mktemp)
    trap 'rm -f "$VARS"' EXIT
    docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' encantos-api | grep -v -e '^DATABASE_URL=' -e '^$' > "$VARS"
    docker exec encantos-postgres psql -U erp_user -d postgres -q -c "CREATE DATABASE $BANCO"
    docker exec encantos-postgres sh -c "for f in /docker-entrypoint-initdb.d/*.sql; do psql -U erp_user -d $BANCO -q -v ON_ERROR_STOP=1 -f \$f >/dev/null || exit 1; done"
    docker create --name "$NOME" --network "$NET" -p "$PORTA:4000" --env-file "$VARS" \
      -e DATABASE_URL="postgresql://erp_user:erp_password@postgres:5432/$BANCO" -e SEED_DEMO=true -e LOJA_MODO_DEMO=true "$IMG" node src/server.js >/dev/null
    docker cp src "$NOME":/app/ >/dev/null
    docker start "$NOME" >/dev/null
    echo "API de ensaio em http://localhost:$PORTA (banco $BANCO)."
    echo "Loja: http://localhost:3001/loja.html?api=$PORTA  ·  conta: clara.almeida@email.com / cliente123"
    ;;
  derrubar)
    derrubar
    echo "Ensaio removido."
    ;;
  *)
    echo "Uso: sh scripts/loja-ensaio.sh subir|derrubar" >&2
    exit 2
    ;;
esac
