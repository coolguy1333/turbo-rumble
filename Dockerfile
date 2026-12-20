# Builds the full Turbo Rumble site (menus, online rooms, leaderboard) as an app
# for WebManager. The build context is the repository root.
#
# Contract (see docs/APP_HOSTING.md in WebManager):
#   - listens on 0.0.0.0:$PORT (WebManager sets PORT=8080)
#   - health check: GET /api/health
#   - reads configuration from the environment (DATABASE_URL)
#   - stops on SIGTERM, logs to stdout

FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.ts ./next.config.ts
RUN mkdir -p /data && chown -R node:node /data && chown -R node:node /app
USER node
EXPOSE 8080
CMD ["sh", "-c", "exec npx next start -p \"$PORT\" -H 0.0.0.0"]
