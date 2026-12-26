FROM node:20-alpine
WORKDIR /app
RUN corepack enable
COPY package.json ./
RUN pnpm install
COPY . .
RUN pnpm prisma:generate && pnpm build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "dist/main.js"]
