FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS dependencies
WORKDIR /app
COPY . .
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
ARG SOURCE_REVISION=working-tree
LABEL org.opencontainers.image.title="HigherEd platform" org.opencontainers.image.revision=$SOURCE_REVISION
WORKDIR /app
COPY --from=dependencies --chown=node:node /app /app
RUN mkdir -p /data /checkpoints && chown node:node /data /checkpoints
ENV NODE_ENV=production PLATFORM_HOST=0.0.0.0 PLATFORM_PORT=8787 PLATFORM_DATA_DIR=/data PLATFORM_AUDIT_CHECKPOINT_FILE=/checkpoints/ledger.checkpoint
USER node
VOLUME ["/data", "/checkpoints"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD ["node", "deploy/platform/healthcheck.mjs"]
STOPSIGNAL SIGTERM
ENTRYPOINT ["node", "deploy/platform/start.mjs"]
