# Node only runs bin/verify-daily.mjs (Daily world board). Current Active LTS = 26.14.0 "Lithium" (nodejs.org/dist/index.json and
# github.com/nodejs/Release schedule.json, checked 2026-12-03); trixie matches ruby:3.4.13-slim. Digest = Docker Hub index digest
# of node:26.14.0-trixie-slim. Bump both lines with the gems. The binary also needs libatomic1 (+ libstdc++6, via build-essential).
FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS node

FROM ruby:3.4.13-slim
COPY --from=node /usr/local/bin/node /usr/local/bin/node

ENV RAILS_ENV=production BUNDLE_DEPLOYMENT=1 BUNDLE_WITHOUT="development:test" PORT=3117
WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential libyaml-dev git libatomic1 \
 && rm -rf /var/lib/apt/lists/* \
 && node --version

COPY Gemfile Gemfile.lock ./
RUN bundle install && rm -rf ~/.bundle "$BUNDLE_PATH"/ruby/*/cache

COPY . .
RUN useradd --uid 1000 --no-create-home rails && mkdir -p tmp /data && chown -R rails tmp /data
USER rails

EXPOSE 3117
CMD ["bin/rails", "server", "-b", "0.0.0.0"]
