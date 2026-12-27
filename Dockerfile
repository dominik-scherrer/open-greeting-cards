# Greeting Cards — one container: the public cards and the admin.
#
# Chromium is here only to render the keepsake PDF when a card is published.
# It is installed through Playwright itself rather than pinned separately, so the
# browser always matches the library version in package-lock.json.

FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    GC_DATA=/data \
    PORT=8080 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app

# dependencies first, so a change to the engine does not re-download a browser
COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
 && npx playwright install --with-deps chromium \
 && npm cache clean --force

COPY . .

# the volume is the only thing that must survive a deploy
VOLUME ["/data"]
EXPOSE 8080

# node runs unprivileged; the volume is chowned at start in case it is new
USER root
RUN printf '#!/bin/sh\nset -e\nmkdir -p "$GC_DATA"\nchown -R node:node "$GC_DATA"\nexec su node -c "node server.js"\n' > /usr/local/bin/start \
 && chmod +x /usr/local/bin/start

HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["start"]
