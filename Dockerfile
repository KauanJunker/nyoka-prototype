# Dependências de produção (better-sqlite3 pode precisar compilar: python3, make, g++)
FROM node:20-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Build do React e do servidor
FROM deps AS build
RUN npm ci
COPY . .
RUN npm run build

# Imagem final, sem ferramentas de compilação
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "dist/server/index.js"]
