# ---------- build stage ----------
FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build


# ---------- runtime stage ----------
FROM node:20-alpine
WORKDIR /app

ENV NODE_ENV=production
# по умолчанию ожидаем, что конфиг примонтирован (compose/контур)
ENV CONFIG_FILE=/etc/postdeploy/config.yaml

# ставим только prod-зависимости
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# копируем артефакты сборки
COPY --from=build /app/dist ./dist

# опционально: можно оставить пример для docker run без volume
COPY config.example.yaml /app/conf
