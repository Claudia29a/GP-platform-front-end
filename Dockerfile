# User story nr 17: the release that is live now. Its page files are carried into the new image, so a patient or GP who
# still has the old app open in a tab can keep using it; they get the new version when they reload. The pipeline
# passes the live image; locally and in tests it is the plain nginx image, which carries nothing.
ARG PREVIOUS_IMAGE=nginxinc/nginx-unprivileged:1.31-alpine
FROM ${PREVIOUS_IMAGE} AS previous
USER root
# Only the previous release's own files (its release-files.txt), so old releases do not pile up.
RUN mkdir -p /carry && cd /usr/share/nginx/html \
    && if [ -f release-files.txt ]; then tar -cf - -T release-files.txt | tar -xf - -C /carry; fi

# Stage 1: build the Angular app.
FROM node:26-alpine AS build
WORKDIR /app

# Install dependencies first, so this layer is cached until package*.json changes.
COPY package.json package-lock.json ./
# --ignore-scripts: dependencies' install scripts never run during the build.
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY . .
# The production build (the default configuration of "ng build"), using the locally installed Angular CLI.
RUN npm run build
# The page files of this release, so the next release can carry them along (user story nr 17).
RUN cd dist/carebridge-front-end/browser \
    && find . -type f \( -name '*.js' -o -name '*.css' -o -name '*.woff2' -o -name '*.png' -o -name '*.svg' -o -name '*.ico' \) \
       | sed 's|^\./||' | sort > release-files.txt
# Extra feature nr 3: the commit this release was built from, so the smoke test can check the live site runs it.
# Declared after the build, so a new commit does not throw away the cached build above.
ARG VERSION=dev
RUN printf '{"version":"%s"}\n' "$VERSION" > dist/carebridge-front-end/browser/version.json

# Stage 2: serve the built files with nginx (runs as a non-root user on port 8080).
FROM nginxinc/nginx-unprivileged:1.31-alpine AS runtime
# The base image can lag behind Alpine's security fixes. Afterwards back to the image's non-root user.
USER root
RUN apk upgrade --no-cache
USER 101
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/maintenance.html /usr/share/nginx/html/maintenance.html
# User story nr 17: off unless an approved maintenance release switches it on.
ENV MAINTENANCE_MODE=off
# First the previous release's page files, then this release's files on top (index.html is always the new one).
COPY --from=previous /carry/ /usr/share/nginx/html/
COPY --from=build /app/dist/carebridge-front-end/browser /usr/share/nginx/html

# Every environment sets API_URL, ACCOUNT_API_URL and GOOGLE_CLIENT_ID. There are no defaults on purpose:
# when one is missing, nginx refuses to start instead of using a wrong address.
EXPOSE 8080
