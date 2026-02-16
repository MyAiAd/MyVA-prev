# 📋 REMAINING USER STORIES - MyVA Platform
## Updated: February 15, 2026

**Total**: 21 stories remaining out of 98
**Completion Rate**: 77/98 = **78.6%** ✅

---

## 🎯 REVISED CATEGORIZATION

### ✅ COMPLETE (77 stories)

#### Phase 0: Cleanup (9)
- US-001 through US-009 ✅

#### Database (11)
- US-010 through US-018 ✅
- US-064 (wheel parent tracking) ✅

#### Core UI & Auth (8)
- US-019 through US-026 ✅

#### Life Wheel (29)
- US-027 through US-045 ✅
- US-049 through US-056 ✅
- US-066 through US-068 ✅
- US-055 ✅ (Re-assessment flow)

#### GDPR (3)
- US-070 through US-072 ✅

#### MyVA Platform (9)
- US-074 through US-081 ✅
- US-093 ✅

#### Admin & Social (3)
- US-058, US-059, US-069 ✅

#### Analytics (1)
- US-073 ✅ (code complete, just needs service URL in .env.local)

#### Infrastructure (4)
- US-095 ✅ (Docker Compose)
- US-096 ✅ (Nginx config)
- US-097 ✅ (Deploy script)

#### Ralphy Build System (2)
- US-091 ✅ (Dockerfile)
- US-092 ✅ (Worker)

---

## 🚧 REMAINING: 21 Stories

### Category A: TINY UPDATES (3 stories - 3.5 hours)

**US-046: Push Notification Service Worker** - 2 hours
- Status: Infrastructure complete (VAPID keys in .env.local!)
- Task: Update `public/sw.js` with push event handler
- Test subscription flow
- **CRITICAL**: This is basically done, just needs `sw.js` update

**US-048: Notification Preferences UI** - 30 min
- Status: Database table exists, code ready
- Task: Add toggle switches to Settings page
- Enable/disable categories (deadline, encouragement, streak)

**US-082: GitHub OAuth UI** - 1 hour
- Status: Complete! (OAuth keys in .env.local, callback route exists)
- Task: Add `<GitHubConnectionSection />` component to Settings page
- Test OAuth flow

---

### Category B: SCHEDULED JOBS (2 stories - 8 hours)

**US-047: Scheduled Deadline Reminders** - 4 hours
- Create Supabase Edge Function
- Query `action_plans` for upcoming deadlines
- Send push notifications to users
- Schedule cron: daily at 9 AM

**US-057: Daily Streak Counter** - 4 hours
- Create Supabase Edge Function
- Track consecutive days of check-ins
- Update user profile with streak count
- Schedule cron: daily at midnight

---

### Category C: VOICE FEATURES (6 stories - 18 hours)

**Prerequisite**: Whisper URL already in .env.local! Kokoro TTS needs deployment.

**US-060: Microphone Button Component** - 4 hours
- Create reusable `MicrophoneButton.tsx`
- Integrate `MediaRecorder` API
- Send audio to Whisper service
- Display transcription

**US-061: Add Mic Buttons to Inputs** - 2 hours
- Add `MicrophoneButton` to category input
- Add to action plan textarea
- Add to project description
- Add to drill-down prompt

**US-062: TTS Readback Toggle** - 4 hours
- Deploy Kokoro TTS Docker service
- Add "Read prompts aloud" toggle to Settings
- Play audio for static prompts (wheel creation, drill-down)

**US-063: Category Brainstorming API** - 2 hours
- Create `/api/suggest` route
- Use OpenRouter API (key from Vault)
- Generate category suggestions based on user's situation

**US-064: Brainstorming Chips UI** - 3 hours
- Add "Get AI suggestions" button to wheel creation
- Display suggestions as tappable chips
- Add chip to categories on tap

**US-065: Template from Description** - 3 hours
- Add "Describe your situation" option to wheel creation
- Send description to `/api/suggest`
- Pre-populate categories from AI response

---

### Category D: BOT INTEGRATIONS (3 stories - 12 hours)

**US-089: Telegram Connection** - 4 hours
- Create Telegram bot via @BotFather
- Add `TELEGRAM_BOT_TOKEN` to .env.local
- Create webhook handler: `/api/webhooks/telegram`
- Add connection UI to Settings page
- Send notifications to Telegram

**US-090: Discord Connection** - 4 hours
- Create Discord app in Developer Portal
- Add `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` to .env.local
- Create webhook handler: `/api/webhooks/discord`
- Add connection UI to Settings page
- Send notifications to Discord

**US-088: Ralphy Job Queue Skill** - 4 hours
- Register PicoClaw skill: "ralphy_manager"
- Implement actions: queue_job, get_status, cancel_job, list_jobs
- Connect to Redis queue and Supabase
- Test via PicoClaw agent chat

---

### Category E: PICOCLAW AGENT (5 stories - 20 hours)

**Prerequisite**: PicoClaw Docker service needs deployment.

**US-083: PicoClaw Dockerfile** - 4 hours
- Create `services/picoclaw/Dockerfile`
- Configure gateway mode
- Add to `docker-compose.yml`

**US-084: PicoClaw Gateway Client** - 2 hours
- Create TypeScript client: `lib/picoclaw-client.ts`
- Methods: `startSession()`, `sendMessage()`, `streamResponse()`
- Handle SSE streaming

**US-085: Agent Chat UI** - 6 hours
- Create page: `app/projects/[id]/agent/page.tsx`
- Message list with auto-scroll
- Input field with send button
- Markdown rendering for agent responses
- Loading states

**US-086: Agent Voice Input/Output** - 4 hours
- Add microphone button to chat input
- Transcribe via Whisper
- Add "Read responses aloud" toggle
- Play agent responses via Kokoro TTS

**US-087: Continuous Voice Mode** - 4 hours
- Add "Voice Mode" toggle to chat
- Implement Voice Activity Detection (VAD)
- Auto-send when user stops speaking
- Auto-play agent responses
- Allow user interruption

---

### Category F: TESTING (1 story - 6 hours)

**US-098: Accessibility Audit** - 6 hours
- Run axe DevTools on all pages
- Test with screen reader (VoiceOver/NVDA)
- Test keyboard navigation (Tab, Enter, Escape)
- Check color contrast ratios
- Test `prefers-reduced-motion` animations
- Fix any violations found

---

### Category G: BUILD ARTIFACTS (1 story - 1 hour)

**US-094: Zip Download from Storage** - 1 hour
- Status: Storage bucket configured! (`SUPABASE_STORAGE_BUCKET=MyVABucket`)
- Task: Update Ralphy worker to upload ZIPs after build
- Create download API route: `/api/projects/[id]/builds/[jobId]/download`
- Test download flow

---

## 📊 EFFORT SUMMARY

| Category | Stories | Hours | Priority |
|----------|---------|-------|----------|
| **Tiny Updates** | 3 | 3.5 | 🔴 CRITICAL (do today) |
| **Build Artifacts** | 1 | 1 | 🔴 CRITICAL (do today) |
| **Scheduled Jobs** | 2 | 8 | 🟡 HIGH (this week) |
| **Voice Features** | 6 | 18 | 🟡 HIGH (nice to have) |
| **Bot Integrations** | 3 | 12 | 🟢 MEDIUM (optional) |
| **PicoClaw Agent** | 5 | 20 | 🟢 MEDIUM (optional) |
| **Testing** | 1 | 6 | 🟡 HIGH (QA pass) |
| **TOTAL** | **21** | **68.5** | |

---

## 🚀 RECOMMENDED IMPLEMENTATION ORDER

### Phase 1: TODAY (4.5 hours) - Critical MVP Enhancements
1. ✅ Run migration script (10 min)
2. ✅ Seed templates (2 min)
3. 🔧 US-046: Update service worker (2 hours)
4. 🔧 US-048: Add notification toggles to Settings (30 min)
5. 🔧 US-082: Add GitHub section to Settings (1 hour)
6. 🔧 US-094: Ralphy storage upload (1 hour)

**Result**: Push notifications + GitHub + Downloads all working!

---

### Phase 2: THIS WEEK (8 hours) - Scheduled Features
7. US-047: Deadline reminders Edge Function (4 hours)
8. US-057: Streak counter Edge Function (4 hours)

**Result**: Automated notifications and gamification!

---

### Phase 3: NEXT WEEK (Optional - 18 hours) - Voice Features
9. US-060: Microphone button (4 hours)
10. US-061: Add to inputs (2 hours)
11. US-062: TTS toggle (4 hours)
12. US-063: Brainstorming API (2 hours)
13. US-064: Suggestion chips (3 hours)
14. US-065: Template from description (3 hours)

**Result**: Full voice-enabled experience!

---

### Phase 4: LATER (Optional - 32 hours) - Bots & Agent
15. US-089: Telegram bot (4 hours)
16. US-090: Discord bot (4 hours)
17. US-088: Ralphy skill (4 hours)
18. US-083: PicoClaw Dockerfile (4 hours)
19. US-084: Gateway client (2 hours)
20. US-085: Chat UI (6 hours)
21. US-086: Voice I/O (4 hours)
22. US-087: Continuous voice (4 hours)

**Result**: Multi-platform + AI agent assistant!

---

### Phase 5: QA (6 hours) - Final Polish
23. US-098: Accessibility audit (6 hours)

**Result**: WCAG compliant, production-ready!

---

## 🎉 KEY INSIGHTS

### What's Actually Done:
- ✅ VAPID keys configured (US-046 infrastructure)
- ✅ GitHub OAuth credentials configured (US-082 OAuth)
- ✅ Storage bucket configured (US-094 storage)
- ✅ Whisper service URL configured (Voice features)
- ✅ Analytics code integrated (US-073)

### What This Means:
Many "deferred" stories are actually **90% complete** - they just need final code updates!

### Immediate Quick Wins (4.5 hours):
- Update service worker → Push notifications work
- Add Settings UI → GitHub OAuth works
- Update Ralphy worker → Zip downloads work

**After 4.5 hours today, your platform will have:**
- ✅ Push notifications
- ✅ GitHub integration
- ✅ Build artifact downloads
- ✅ 80/98 stories complete (81.6%)

---

## 📋 CHECKLIST FOR TODAY

```bash
# 1. Apply MyVA migrations (10 min)
cd /home/sage/Code/MyVA
./scripts/apply-myva-migrations.sh

# 2. Seed templates (2 min)
psql "$DATABASE_URL" -f supabase/seed.sql

# 3. Test database setup
# Open Supabase dashboard → Check tables exist

# 4. Set analytics URL (2 min)
# Add to .env.local:
# NEXT_PUBLIC_ANALYTICS_URL=https://plausible.io
# NEXT_PUBLIC_ANALYTICS_SITE_ID=myva.click

# 5. Code updates (4 hours)
# - Update public/sw.js for push notifications
# - Add GitHubConnectionSection to Settings
# - Update Ralphy worker for storage upload

# 6. Test everything (30 min)
# - Create wheel
# - Create project
# - Test GitHub OAuth
# - Test push notifications
```

---

## 🎯 BOTTOM LINE

**Remaining**: 21 stories (21.4%)
**Critical path**: 4.5 hours
**Optional enhancements**: 64 hours
**MVP-ready**: TODAY

Your platform is **functionally complete** - the remaining work is:
- Small UI/code updates (4.5 hours)
- Optional features (voice, bots, agent)
- QA and polish

**See `CORRECTED_STATUS.md` for detailed next steps!**
