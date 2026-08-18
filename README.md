# postdeploy-tests

Post-deployment validation runner for HTTP, PostgreSQL and Kafka checks. Test scenarios are described in YAML and executed as individual, sequence or parallel group steps.

## Requirements

- Node.js 20+
- npm
- Docker / Docker Compose for the local integration environment

## Repository layout

```text
src/                  application source
config/               runtime configuration examples
test/configs/          validation and integration fixtures
test/wiremock/         WireMock fixtures
compose.yaml           local PostgreSQL, Kafka and WireMock environment
Dockerfile             production runner image
```

## Local setup

Create a local environment file if needed:

```bash
cp .env.example .env.local
```

Install dependencies and build:

```bash
npm install
npm run build
```

Run with the default example config:

```bash
npm start
```

Run with an explicit config:

```bash
CONFIG_FILE=./config/config.example.yaml npm start
```

PowerShell:

```powershell
$env:CONFIG_FILE="./config/config.example.yaml"
npm start
```

The process exits with:

- `0` — all checks passed
- `1` — at least one check failed
- `2` — configuration or fatal runtime error

## Docker Compose

Start only the local dependencies:

```bash
docker compose up -d
```

Run the dependencies and the postdeploy runner:

```bash
docker compose --profile app up --build --abort-on-container-exit
```

Stop the environment:

```bash
docker compose down
```

The container mounts `config/config.docker.yaml` to `/etc/postdeploy/config.yaml`.

## Configuration

Runtime examples live under `config/`:

- `config/config.example.yaml` — local/example configuration using environment variables
- `config/config.docker.yaml` — configuration for `compose.yaml`

Local or environment-specific files should not be committed. Use names such as:

```text
config/config.local.yaml
config/config.stage.yaml
```

and point `CONFIG_FILE` to the required file.

Supported step types:

- `http`
- `postgres`
- `kafka`
- `sequence`
- `group`
- `assert`

HTTP requests support method, headers, body and query parameters. The loader also accepts the nested `request:` form used by production scenarios.

## Test fixtures

Reusable config fixtures are grouped by purpose:

```text
test/configs/assert/
test/configs/group/
test/configs/kafka/
test/configs/postgres/
test/configs/sequence/
test/configs/validation/
```

Example:

```bash
CONFIG_FILE=./test/configs/golden.yaml npm start
```

WireMock mappings used by the local Compose environment are stored under `test/wiremock/`.

## Environment variables

See `.env.example` for the supported local values. Do not commit credentials or environment-specific runtime configs.
