# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.20.0 --activate
WORKDIR /app

FROM base AS deps
# This is a single-package image build. Add an image-local workspace root so pnpm
# can also honor the repository's explicit allow-list for dependency build scripts.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN sed -i '1i packages:\n  - "."\n' pnpm-workspace.yaml \
  && sed -i '/^onlyBuiltDependencies:/a\  - esbuild' pnpm-workspace.yaml \
  && pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Placeholders used only while Next.js collects routes. Supply the real values at runtime.
RUN DATABASE_URL="postgresql://warimeshi:warimeshi_dev_only@postgres:5432/warimeshi" \
  AUTH_URL="http://127.0.0.1:8081" \
  NEXT_PUBLIC_SITE_URL="http://127.0.0.1:8081" \
  AUTH_SECRET="build-only-auth-secret-not-for-production" \
  AUTH_GOOGLE_ID="build-only-google-id" \
  AUTH_GOOGLE_SECRET="build-only-google-secret" \
  AUTH_LINE_ID="build-only-line-id" \
  AUTH_LINE_SECRET="build-only-line-secret" \
  INVITE_PASSWORD_SECRET="build-only-invite-secret" \
  pnpm build

FROM node:24-alpine AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME="0.0.0.0"
ENV PORT=3000
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs nextjs

COPY --from=build --chown=nextjs:nodejs /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
