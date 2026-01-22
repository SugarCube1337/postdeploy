FROM node:20-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY config.example.yaml ./config.example.yaml

RUN npm run build

ENV CONFIG_FILE=/app/config.example.yaml
CMD ["node", "dist/main.js"]
