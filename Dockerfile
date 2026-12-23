FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer fonts-liberation && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
COPY demonstracao ./demonstracao
ENV NODE_ENV=production PORT=3000 DADOS_DIR=/dados CONFIAR_PROXY=1 TZ=America/Sao_Paulo
VOLUME /dados
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "src/servidor.js"]
