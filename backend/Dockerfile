FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl poppler-utils tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
# Prisma migrations and the optional demo seed need the existing CLI tools.
RUN npm ci --include=dev
COPY . .
RUN npm run build && mkdir -p /app/uploads

ENV NODE_ENV=production \
    POPPLER_BIN_PATH=/usr/bin \
    TESSERACT_LANG_PATH=/usr/share/tesseract-ocr/5/tessdata \
    UPLOAD_DIR=/app/uploads

EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main.js"]
