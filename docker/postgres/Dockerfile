FROM pgvector/pgvector:pg16

COPY init.sql /docker-entrypoint-initdb.d/01-init.sql
COPY 02-catalogo-oficial.sql /docker-entrypoint-initdb.d/02-catalogo-oficial.sql
COPY seed.sql /docker-entrypoint-initdb.d/03-seed.sql
