#!/usr/bin/env bash
# Disposable, synthetic SQL Server for the measurement cleanup integration suite.
set +x
set -euo pipefail
cd "$(dirname "$0")/.."

endpoint=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
if [[ "$endpoint" != unix://* ]]; then
  echo 'A local Docker socket is required.' >&2
  exit 1
fi
unset DOCKER_CONTEXT
export DOCKER_HOST="$endpoint"

# No shared volumes, fixed host ports, application credentials or .env files.
export MSSQL_SA_PASSWORD
MSSQL_SA_PASSWORD="Aa1!$(openssl rand -hex 24)"
container=$(docker run --detach --rm --platform linux/amd64 \
  --label poms.measurement-cleanup-test=true \
  --publish 127.0.0.1::1433 --env ACCEPT_EULA=Y --env MSSQL_PID=Developer \
  --env MSSQL_SA_PASSWORD mcr.microsoft.com/mssql/server:2022-latest)
unset MSSQL_SA_PASSWORD
trap 'docker stop --timeout 10 "$container" >/dev/null' EXIT
trap 'exit 130' INT TERM

export POMS_CLEANUP_SQL_TEST_PASSWORD
POMS_CLEANUP_SQL_TEST_PASSWORD="Aa1!$(openssl rand -hex 24)"
sqlcmd() {
  docker exec -i --env POMS_CLEANUP_SQL_TEST_PASSWORD "$container" sh -ec '
    export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"
    exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b -l 3 "$@"
  ' sqlcmd "$@"
}

echo 'Waiting for the isolated SQL Server...'
deadline=$((SECONDS + 120))
until sqlcmd -Q 'SELECT 1' </dev/null >/dev/null 2>&1; do
  if (( SECONDS >= deadline )) || [[ "$(docker inspect -f '{{.State.Running}}' "$container")" != true ]]; then
    echo 'The isolated SQL Server did not become ready.' >&2
    exit 1
  fi
  sleep 2
done

sqlcmd <<'SQL'
CREATE DATABASE [poms_measurement_cleanup_test];
GO
CREATE LOGIN [cleanup_runner] WITH PASSWORD=N'$(POMS_CLEANUP_SQL_TEST_PASSWORD)',
  DEFAULT_DATABASE=[poms_measurement_cleanup_test];
GO
USE [poms_measurement_cleanup_test];
GO
EXEC sys.sp_addextendedproperty @name=N'PomsTestPurpose', @value=N'measurement-cleanup-synthetic-only';
CREATE USER [cleanup_runner] FOR LOGIN [cleanup_runner];
ALTER ROLE [db_owner] ADD MEMBER [cleanup_runner];
GO
SQL

binding=$(docker port "$container" 1433/tcp)
[[ "$binding" =~ ^127\.0\.0\.1:([0-9]+)$ ]] || exit 1
port=${BASH_REMATCH[1]}
for key in ${!DB_@} ${!PARAMETER_DB_@}; do unset "$key"; done
export NODE_ENV=test DOTENV_CONFIG_PATH=/dev/null
export POMS_CLEANUP_SQL_TEST_ENABLED=true
export POMS_CLEANUP_SQL_TEST_HOST=127.0.0.1 POMS_CLEANUP_SQL_TEST_PORT="$port"
export POMS_CLEANUP_SQL_TEST_DATABASE=poms_measurement_cleanup_test
export POMS_CLEANUP_SQL_TEST_USER=cleanup_runner
node_modules/.bin/jest --runInBand --verbose --runTestsByPath \
  tests/integration/connection-measurement-cleanup.sql-server.test.ts
