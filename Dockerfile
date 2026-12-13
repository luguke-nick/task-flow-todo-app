FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm install --no-audit --no-fund \
  && npm --prefix server install --no-audit --no-fund \
  && npm --prefix client install --no-audit --no-fund

COPY server ./server
COPY client ./client

RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY server/package.json ./server/
RUN npm --prefix server install --omit=dev --no-audit --no-fund

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 4000
CMD ["node", "server/dist/index.js"]
