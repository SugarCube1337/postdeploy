ARG IMG=docker.repo-ci.sfera.inno.local/cont-docker-pub/node:20.18.3-alpine3.21

FROM ${IMG} AS build
WORKDIR /app

COPY package*.json ./
RUN npm install --include=dev

COPY tsconfig.json ./
COPY webpack.config.js ./
COPY src ./src

RUN npm run build:webpack

FROM ${IMG} AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV CONFIG_FILE=/etc/postdeploy/config.yaml

COPY --from=build /app/dist ./dist

CMD ["node", "dist/main.js"]
