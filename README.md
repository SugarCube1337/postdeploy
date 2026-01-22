## postdeploy-tests
## 1. Запуск через Docker Compose 
### 1.2 Запуск окружения и тестов

    docker compose up --build --abort-on-container-exit

Коды завершения:
- `0` — все проверки прошли успешно
- `1` — есть упавшие проверки
- `2` — фатальная ошибка выполнения

## 2 Локальный запуск 
###  2.1 Установка зависимостей

    npm install

---

###  2.2 Сборка проекта

    npm run build

---
### 2.3 Установка переменных окружения

Linux:

    export PG_DSN="postgres://user:password@localhost:5432/postgres"
    export KAFKA_BROKERS="localhost:9092"

Windows (PowerShell):

    $env:PG_DSN="postgres://user:password@localhost:5432/postgres"
    $env:KAFKA_BROKERS="localhost:9092"

---
---

### 2.4 Запуск тестов

    node dist/main.js

Запуск с указанием конфига:

    CONFIG_FILE=./config.example.yaml node dist/main.js

---
## 3. Запуск в Docker без Compose

### 3.1 Сборка образа

    docker build -t postdeploy-tests .

---

### 3.2 Запуск контейнера

    docker run --rm \
      -e CONFIG_FILE=/app/config.example.yaml \
      -e PG_DSN=postgres://postgres:postgres@postgres:5432/postgres \
      -e KAFKA_BROKERS=kafka:9092 \
      postdeploy-tests


---


## 4. Проверка логов

Логи выводятся в стандартный вывод и имеют формат:

    [2026-01-22T08:25:48.123Z] Postdeploy tests starting {"configFile":"./config.yaml"}
    [2026-01-22T08:25:48.125Z] STEP START: users-api health
    [2026-01-22T08:25:48.126Z] HTTP request {"url":"http://users-api:8080/health","timeoutMs":8000}
    [2026-01-22T08:25:50.761Z] RETRY 1/1: users-api health
    [2026-01-22T08:25:50.762Z] HTTP request {"url":"http://users-api:8080/health","timeoutMs":8000}
    [2026-01-22T08:25:53.070Z] STEP END: users-api health {"status":"FAIL","durationMs":4945}
    [2026-01-22T08:25:53.071Z] Postdeploy tests finished {"ok":false}

---