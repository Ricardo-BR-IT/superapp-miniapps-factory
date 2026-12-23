FROM node:20-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8899

COPY package.json vendor_profile.json ./
COPY sdk ./sdk
COPY backend ./backend
COPY . ./

EXPOSE 8899

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8899) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/server.js"]
