# postdeploy-tests

Небольшой runner для post-deploy проверок HTTP, PostgreSQL и Kafka. Сценарии описываются в YAML-конфигах и выполняются как отдельные шаги, последовательности или группы.

## Требования

- Node.js 20+
- npm
- Docker Compose — только для локального окружения

## Быстрый старт

Установить зависимости и собрать проект:

```bash
npm install
npm run build
```

Запустить с примером конфига:

```bash
CONFIG_FILE=./config/config.example.yaml npm start
```

PowerShell:

```powershell
$env:CONFIG_FILE="./config/config.example.yaml"
npm start
```

Коды завершения:

- `0` — все проверки прошли
- `1` — есть упавшие проверки
- `2` — ошибка конфигурации или выполнения

## Docker

Поднять локальные PostgreSQL, Kafka и WireMock:

```bash
docker compose up -d
```

Запустить окружение вместе с runner:

```bash
docker compose --profile app up --build --abort-on-container-exit
```

Остановить окружение:

```bash
docker compose down
```

## Конфиги

Основные примеры находятся в `config/`:

- `config/config.example.yaml` — пример для локального запуска
- `config/config.docker.yaml` — конфиг для `compose.yaml`

Локальные конфиги в репозиторий не коммитятся. Например:

```text
config/config.local.yaml
```

Для запуска укажите путь через `CONFIG_FILE`.

Поддерживаемые шаги:

- `http`
- `postgres`
- `kafka`
- `sequence`
- `group`
- `assert`

Тестовые примеры лежат в `test/configs/`, WireMock mappings — в `test/wiremock/`.

## Структура

```text
src/             исходный код
config/          примеры runtime-конфигов
test/configs/    тестовые YAML-сценарии
test/wiremock/   WireMock mappings
compose.yaml     локальное окружение
Dockerfile       образ runner
```

Переменные окружения для локального запуска перечислены в `.env.example`.
