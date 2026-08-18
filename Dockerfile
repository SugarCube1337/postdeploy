ARG IMG=docker.repo-ci.sfera.inno.local/cont-docker-pub/node:20.18.3-alpine3.21

FROM ${IMG} AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci --include=dev

COPY tsconfig.json ./
COPY src ./src

RUN npm run build


FROM ${IMG} AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV CONFIG_FILE=/etc/postdeploy/config.yaml

#COPY package*.json ./
#RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

CMD ["node", "dist/main.js"]