FROM node:22-bookworm-slim
WORKDIR /srv/dalpha
RUN chown node:node /srv/dalpha
USER node
COPY --chown=node:node app/package.json app/package-lock.json ./
RUN npm ci
COPY --chown=node:node app/ ./
ENV DALPHA_BIND_HOST=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
EXPOSE 3129
CMD ["npm", "run", "dev"]
