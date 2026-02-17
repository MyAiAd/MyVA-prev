# ZeroClaw Runtime Dockerfile for MyVA
# Multi-stage build: compile from source, run in minimal Debian image
# This Dockerfile lives in the MyVA repo (not the zeroclaw submodule)
# so we can maintain MyVA-specific entrypoint logic.
#
# Build from repo root:
#   docker build -f services/zeroclaw-runtime/Dockerfile .
#
# Note: Build context must be the MyVA repo root so we can COPY from services/zeroclaw/

# ── Stage 1: Build ZeroClaw from source ──────────────────────────────────────
# Use 1.82 as the base; zeroclaw's rust-toolchain.toml requests 1.92.0 but
# we delete it below so the pre-installed toolchain is used as-is.
# If a newer image is needed, bump this tag — rust:1.82-slim is the tested baseline.
FROM rust:1.82-slim AS builder

WORKDIR /build

# Install build dependencies (git required to clone zeroclaw source below)
RUN apt-get update && apt-get install -y \
    pkg-config \
    libssl-dev \
    ca-certificates \
    git \
    && rm -rf /var/lib/apt/lists/*

# Clone ZeroClaw from its public GitHub repo.
# This makes the Docker build independent of the host's submodule checkout state
# so the image can be rebuilt anywhere without `git submodule update` having run first.
# Pin to a specific commit via --build-arg ZEROCLAW_REF=<sha> if needed.
ARG ZEROCLAW_REF=main
RUN git clone --depth=1 --branch "${ZEROCLAW_REF}" \
    https://github.com/MyAiAd/zeroclaw.git /build

# Remove the toolchain override file so cargo uses the image's pre-installed Rust
# (avoids rustup trying to download a different version during the build step)
RUN rm -f rust-toolchain.toml rust-toolchain

# Build in release mode (first run takes 5-10 min; Docker layer caching helps on rebuilds)
RUN cargo build --release && \
    cp target/release/zeroclaw /usr/local/bin/zeroclaw && \
    strip /usr/local/bin/zeroclaw

# ── Stage 2: Minimal runtime image ───────────────────────────────────────────
FROM debian:bookworm-slim AS runtime

# Install runtime deps.
# Deliberately minimal — only what ZeroClaw actually needs to run.
# node/npm are NOT installed here to keep image size small.
# If a project needs node, add it to a separate tool container.
RUN apt-get update && apt-get install -y \
    ca-certificates \
    openssl \
    curl \
    git \
    python3 \
    && rm -rf /var/lib/apt/lists/*

# Copy compiled binary
COPY --from=builder /usr/local/bin/zeroclaw /usr/local/bin/zeroclaw

# Copy config generator script (run at container startup)
COPY services/zeroclaw-runtime/generate-config.py /usr/local/bin/generate-zeroclaw-config.py
COPY services/zeroclaw-runtime/entrypoint.sh /usr/local/bin/zeroclaw-entrypoint.sh
RUN chmod +x /usr/local/bin/zeroclaw-entrypoint.sh /usr/local/bin/generate-zeroclaw-config.py

# Create config directory and state mount point
RUN mkdir -p /root/.zeroclaw /state

# /state is a Docker volume for persistent per-project HOME directories
# Each project gets: /state/<sessionKey>/.zeroclaw/config.toml + SQLite memory
VOLUME ["/state"]

# Health/daemon port
EXPOSE 3000

# The entrypoint generates /root/.zeroclaw/config.toml from env vars at startup,
# then runs zeroclaw with the provided CMD arguments.
ENTRYPOINT ["/usr/local/bin/zeroclaw-entrypoint.sh"]
CMD ["daemon"]
