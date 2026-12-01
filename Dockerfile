FROM node:24-alpine

RUN apk add --no-cache tzdata
ENV TZ=Europe/Berlin

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN mkdir -p /data && chown node:node /data
ENV DATABASE_PATH=/data/devnext.db
EXPOSE 3000
USER node
CMD ["node", "dist/server.js"]