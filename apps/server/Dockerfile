FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/

RUN npm ci --workspace=@openboard/shared --workspace=@openboard/server

COPY packages/shared ./packages/shared
COPY apps/server ./apps/server

RUN npm run build --workspace=@openboard/shared \
 && npm run prisma:generate --workspace=@openboard/server \
 && npm run build --workspace=@openboard/server

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/apps/server/package.json ./apps/server/
COPY --from=builder /app/apps/server/prisma ./apps/server/prisma
COPY --from=builder /app/apps/server/dist ./apps/server/dist

EXPOSE 4000
CMD ["sh", "-c", "npx prisma db push --schema=apps/server/prisma/schema.prisma --skip-generate && node apps/server/dist/index.js"]
