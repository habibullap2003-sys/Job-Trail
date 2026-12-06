FROM node:24-alpine

WORKDIR /app/backend

COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/ ./
COPY shared/ /app/shared/

ENV NODE_ENV=production

CMD ["npm", "start"]
