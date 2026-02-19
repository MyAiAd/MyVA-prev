# MyVA Platform

A comprehensive platform combining the Life Wheel Decision Engine with a complete application building system. Build better apps by understanding what truly matters to you.

## Overview

MyVA helps you:
1. **Decide what to build** - Use the Life Wheel Decision Engine to identify meaningful problems
2. **Build it fast** - Use the PRD editor and Ralphy build system to go from idea to code
3. **Stay accountable** - Track action plans and progress with built-in accountability features

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                       MyVA Platform                         │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌──────────────────────┐  ┌──────────────────────────┐   │
│  │  Life Wheel Engine   │  │   MyVA Platform          │   │
│  ├──────────────────────┤  ├──────────────────────────┤   │
│  │ • Category Input     │  │ • Projects Dashboard     │   │
│  │ • Rating System      │  │ • PRD Editor             │   │
│  │ • Wheel Viz          │  │ • GitHub Integration     │   │
│  │ • Drill-down         │  │ • ZeroClaw Agent Chat    │   │
│  │ • Action Plans       │  │ • Ralphy Build Queue     │   │
│  │ • Templates          │  │ • Build Progress View    │   │
│  └──────────────────────┘  └──────────────────────────┘   │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│                    Core Infrastructure                      │
├─────────────────────────────────────────────────────────────┤
│  • Next.js 14 (App Router)     • Supabase (Auth + DB)     │
│  • TypeScript                   • Row-Level Security       │
│  • Tailwind CSS                 • Supabase Vault           │
│  • PWA (next-pwa)               • Push Notifications       │
├─────────────────────────────────────────────────────────────┤
│                   Docker Services (Hetzner)                 │
├─────────────────────────────────────────────────────────────┤
│  • Redis (job queue + cache)   • ZeroClaw (AI agent)      │
│  • Whisper (speech-to-text)    • Ralphy (build system)    │
│  • Kokoro (text-to-speech)     • Nginx (reverse proxy)    │
└─────────────────────────────────────────────────────────────┘
```

## Tech Stack

### Frontend
- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **UI Components**: Radix UI
- **Charts**: D3.js / SVG for wheel visualization
- **PWA**: next-pwa with service worker

### Backend
- **Database**: Supabase (PostgreSQL with RLS)
- **Auth**: Supabase Auth (email/password + OAuth)
- **Storage**: Supabase Storage (build artifacts)
- **Secrets**: Supabase Vault (encrypted API keys)
- **API**: Next.js API routes

### Docker Services
- **Redis**: Job queue and caching layer
- **Whisper**: Self-hosted speech-to-text (faster-whisper)
- **Kokoro**: Text-to-speech engine
- **ZeroClaw**: Rust-based AI agent with tool calling, SQLite memory, and MCP support
- **Ralphy**: Autonomous build system in isolated containers
- **Nginx**: Reverse proxy with SSL and rate limiting

### Infrastructure
- **Hosting**: Hetzner VPS (Docker Compose)
- **CDN**: Cloudflare
- **SSL**: Cloudflare origin certificates
- **Monitoring**: Self-hosted analytics (Umami/Plausible CE)

## Repository Links

- **Main Platform**: [github.com/MyAiAd/MyVA](https://github.com/MyAiAd/MyVA)
- **ZeroClaw Agent**: [github.com/MyAiAd/zeroclaw](https://github.com/MyAiAd/zeroclaw)
- **Ralphy Build System**: [github.com/MyAiAd/Ralphy](https://github.com/MyAiAd/Ralphy)

## Getting Started

### Prerequisites

- Node.js 18+
- Docker and Docker Compose (for local services)
- Supabase account (or self-hosted Supabase)
- OpenRouter API key (for AI features)

### Local Development Setup

1. **Clone the repository**
```bash
git clone https://github.com/MyAiAd/MyVA.git
cd MyVA
```

2. **Install dependencies**
```bash
npm install
```

3. **Set up environment variables**
```bash
cp .env.example .env.local
```

Edit `.env.local` with your credentials (n8n/ZeroClaw contract is documented in `docs/N8N_ENV_CONTRACT.md`):
```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=your-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-key

# Docker Services (local)
WHISPER_SERVICE_URL=http://localhost:8000
KOKORO_SERVICE_URL=http://localhost:8001
ZEROCLAW_COMPOSE_DIR=/path/to/MyVA          # Directory containing docker-compose.yml

# Redis
REDIS_URL=redis://localhost:6379

# Optional: Analytics
NEXT_PUBLIC_ANALYTICS_URL=http://localhost:3001
```

Validate required runtime variables before starting services:
```bash
npm run env:validate:n8n -- --env-file .env.local
```

4. **Run Docker services**
```bash
docker-compose up -d
```

5. **Run database migrations**
```bash
npm run db:push
```

6. **Start the development server**
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the app.

### First-Time Setup

1. Register a new account at `/register`
2. Add your OpenRouter API key in Settings > Voice & AI Utilities
3. Test the connection
4. Start creating your first Life Wheel!

## Key Features

### Life Wheel Decision Engine
- **Category Definition**: Add 3-12 categories representing life areas
- **Happiness Rating**: Rate satisfaction (not skill) from 1-10
- **Visual Wheel**: See your balance at a glance
- **Drill-Down**: Break categories into sub-categories for deeper insight
- **Action Plans**: Commit to +1 improvements with deadlines
- **Templates**: Start from system templates or create your own
- **Trends**: Track category ratings over time
- **Accountability**: Share progress with partners

### MyVA Platform (App Builder)
- **Projects**: Manage multiple app-building projects
- **PRD Editor**: Markdown editor with preview
- **AI Brainstorming**: Generate PRD from voice or text descriptions
- **GitHub Integration**: OAuth connection for auto-commits
- **Ralphy Integration**: Queue builds and track progress
- **ZeroClaw Chat**: AI agent for project guidance (Rust-based, MCP-enabled)
- **Voice Mode**: Continuous voice conversation with VAD

### Voice & AI Utilities
- **Speech-to-Text**: Self-hosted Whisper (faster than cloud APIs)
- **Text-to-Speech**: Kokoro TTS with natural voices
- **Voice Input**: Microphone buttons on all text inputs
- **Continuous Voice Mode**: Hands-free conversations with VAD

### Privacy & Security
- **Row-Level Security**: Every user sees only their data
- **Encrypted Secrets**: API keys stored in Supabase Vault
- **GDPR Compliant**: Data export, deletion with 7-day grace
- **No Tracking**: Self-hosted analytics, no third-party cookies
- **OAuth Support**: Google, Apple, GitHub

## Project Structure

```
MyVA/
├── app/                    # Next.js App Router
│   ├── api/               # API routes
│   ├── dashboard/         # Main app pages
│   └── (auth)/            # Auth pages (login, register)
├── components/            # React components
│   ├── ui/               # Base UI components
│   ├── layout/           # Layout components
│   ├── auth/             # Auth components
│   └── voice/            # Voice components
├── lib/                   # Utility functions
│   ├── database.ts       # Supabase client
│   ├── auth.ts           # Auth helpers
│   └── config.ts         # Config utilities
├── services/              # External services
│   ├── zeroclaw/         # ZeroClaw agent (Rust, git submodule)
│   ├── zeroclaw-runtime/ # ZeroClaw Docker wrapper + config
│   └── ralphy/           # Ralphy build system
├── supabase/
│   └── migrations/       # Database migrations
├── public/               # Static assets
│   ├── vad/              # VAD model files
│   └── manifest.json     # PWA manifest
└── docker-compose.yml    # Local services stack
```

## Development Scripts

```bash
npm run dev          # Start dev server
npm run build        # Build for production
npm run start        # Start production server
npm run type-check   # Run TypeScript checks
npm run lint         # Run ESLint
npm run db:push      # Push Supabase migrations
```

## Deployment

See [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) for full deployment instructions to Hetzner VPS with Docker Compose.
For n8n workflow backup/restore operations, see [docs/N8N_BACKUP_RESTORE_RUNBOOK.md](./docs/N8N_BACKUP_RESTORE_RUNBOOK.md).
For internal token rotation, see [docs/N8N_INTERNAL_TOKEN_ROTATION.md](./docs/N8N_INTERNAL_TOKEN_ROTATION.md).
For Hetzner production dry-run + rollback drill execution, see [docs/N8N_HETZNER_UAT_ROLLBACK_DRILL.md](./docs/N8N_HETZNER_UAT_ROLLBACK_DRILL.md).
Use [docs/N8N_PRODUCTION_SIGNOFF_TEMPLATE.md](./docs/N8N_PRODUCTION_SIGNOFF_TEMPLATE.md) to capture launch evidence/signoff.

Quick steps:
1. Provision Hetzner VPS (4 CPU, 16GB RAM minimum)
2. Install Docker and Docker Compose
3. Configure Cloudflare DNS and SSL
4. Clone repo and set environment variables
5. Run `./scripts/deploy.sh`
6. Configure Nginx reverse proxy
7. Run database migrations
8. Verify health checks

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

## License

MIT License - see [LICENSE](LICENSE) file for details.

## Support

For issues and questions:
- GitHub Issues: [github.com/MyAiAd/MyVA/issues](https://github.com/MyAiAd/MyVA/issues)
- Email: support@myva.app

---

**MyVA** - Make better decisions. Build better apps. Live a better life.
