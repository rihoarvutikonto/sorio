FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY landing ./landing
COPY scripts ./scripts
ENV PORT=8080
ENV HOST=0.0.0.0
EXPOSE 8080
CMD ["node", "scripts/serve-landing.mjs"]
