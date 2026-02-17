Поднять окружение:
```bash 
docker compose -f docker-compose.env.yml up -d
```
Подготовить env:
```bash 
cp .env.example .env.local
```
Запуск раннера:
```bash 
set -a && source ./.env.local && set +a
npm run build
node dist/main.js
```