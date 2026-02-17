# PicoClaw Agent Integration Guide

## Overview
PicoClaw is a modular AI agent system with skill-based architecture. This guide covers integration with MyVA platform (US-083 through US-087).

## Architecture

```
┌─────────────────┐
│   Next.js App   │
│   (MyVA)        │
└────────┬────────┘
         │
         │ HTTP/SSE
         ▼
┌─────────────────┐
│  PicoClaw       │
│  Gateway        │
│  (Docker)       │
└────────┬────────┘
         │
         │ Skills API
         ▼
┌─────────────────┐
│   Skills        │
│   - Ralphy      │
│   - GitHub      │
│   - Web Search  │
└─────────────────┘
```

## US-083: PicoClaw Dockerfile

Located at `services/picoclaw/Dockerfile`:

**Features:**
- Multi-stage Go build
- Gateway mode configuration
- Redis connection for session state
- OpenRouter API integration
- Internal Docker network only
- Resource limits: 1 CPU, 512MB RAM
- Health check endpoint

**Configuration:**
```yaml
# docker-compose.yml entry
services:
  picoclaw:
    build: ./services/picoclaw
    environment:
      - GATEWAY_MODE=true
      - OPENROUTER_API_KEY=${OPENROUTER_API_KEY}
      - REDIS_URL=redis://redis:6379
    networks:
      - myva-internal
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

## US-084: Gateway Client

TypeScript client at `lib/picoclaw-client.ts`:

**Methods:**
```typescript
interface PicoClawClient {
  // Session management
  createSession(userId: string, projectId?: string): Promise<SessionResponse>;
  getSession(sessionId: string): Promise<SessionResponse>;
  
  // Messaging
  sendMessage(sessionId: string, message: string): Promise<MessageResponse>;
  streamResponse(sessionId: string, message: string): AsyncGenerator<string>;
  
  // Skills
  listSkills(): Promise<Skill[]>;
  registerSkill(skill: SkillDefinition): Promise<void>;
  
  // History
  getSessionHistory(sessionId: string): Promise<Message[]>;
}
```

**Usage:**
```typescript
const client = new PicoClawClient({
  baseUrl: process.env.PICOCLAW_GATEWAY_URL,
  apiKey: userApiKey, // From Vault
});

// Create session
const session = await client.createSession(userId, projectId);

// Send message
const response = await client.sendMessage(session.id, "Help me with my PRD");

// Stream response (SSE)
for await (const chunk of client.streamResponse(session.id, message)) {
  // Process streaming chunk
}
```

## US-085: Agent Chat UI

Chat interface at `app/projects/[id]/agent/page.tsx`:

**Features:**
- Message list with auto-scroll
- Text input field
- Send button
- Markdown rendering (code blocks, lists, etc.)
- Loading states (typing indicator)
- Session persistence across reloads
- Project context awareness
- Error handling and retry

**Components:**
```
AgentChatPage
├── MessageList
│   ├── UserMessage
│   └── AgentMessage (Markdown)
├── ChatInput
│   ├── Textarea (auto-resize)
│   └── SendButton
└── LoadingIndicator
```

## US-086: Voice Input/Output

Voice integration for agent chat:

**Features:**
- Mic button in chat input
- Transcription via Whisper service
- TTS playback of agent responses (Kokoro)
- Toggle for "Read aloud" mode
- Fallback to text if voice fails
- Stop/skip audio button

**Implementation:**
```typescript
// Voice input
<MicrophoneButton
  onTranscript={(text) => setMessage(text)}
  onError={(err) => console.error(err)}
/>

// Voice output (when enabled)
const { speak, stop, isSpeaking } = useTTS({ enabled: ttsEnabled });

useEffect(() => {
  if (ttsEnabled && lastAgentMessage) {
    speak(lastAgentMessage);
  }
}, [lastAgentMessage, ttsEnabled]);
```

## US-087: Continuous Voice Mode

Full voice conversation with VAD:

**Features:**
- "Voice Mode" toggle button
- Auto-activate mic after agent response
- Voice Activity Detection (@ricky0123/vad-web)
- Auto-send on speech end detection
- Agent responses via Kokoro TTS
- Interrupt capability (tap to stop TTS, activate mic)
- Visual indicator (pulsing mic icon)
- Deactivate by toggle or navigation

**Flow:**
```
1. User enables Voice Mode
2. Mic activates
3. VAD detects speech
4. Speech ends → auto-transcribe → send to agent
5. Agent responds
6. TTS plays response
7. Response ends → return to step 2
```

**Interruption:**
- User taps anywhere during TTS
- TTS stops
- Mic activates immediately
- User can speak new input

## US-088: Ralphy Job Queue Skill

PicoClaw skill for Ralphy integration:

**Skill Definition:**
```typescript
{
  name: "ralphy-queue",
  description: "Manage Ralphy build jobs",
  actions: [
    {
      name: "queue_build",
      description: "Queue a new build job",
      parameters: {
        project_id: "string",
        prd_content: "string",
        github_repo: "string (optional)"
      }
    },
    {
      name: "check_status",
      description: "Check build job status",
      parameters: {
        job_id: "string"
      }
    },
    {
      name: "cancel_build",
      description: "Cancel a running build",
      parameters: {
        job_id: "string"
      }
    },
    {
      name: "list_jobs",
      description: "List user's build jobs",
      parameters: {
        user_id: "string"
      }
    }
  ]
}
```

**Redis Integration:**
- Job data: `ralphy:jobs:{job_id}`
- Queue: `ralphy:queue` (sorted set by priority/timestamp)
- Status updates: pub/sub channel

## Session Storage

Agent sessions stored in Supabase:

**Tables:**
- `agent_sessions`: Session metadata
- `agent_messages`: Message history

**Session Lifecycle:**
1. Create session on first message
2. Store messages as they're sent/received
3. Load history on page load
4. Update last_active_at on each message
5. Session expires after 24 hours of inactivity

## Implementation Status

⚠️ **Placeholder**: Requires PicoClaw service deployment.

**What's ready:**
- Client interface design (`lib/picoclaw-client.ts`)
- Database schema for sessions/messages
- UI component structure
- Voice integration hooks
- Skill registration pattern

**What's needed:**
- Deploy PicoClaw Docker service
- Implement gateway client
- Build UI components
- Test voice mode end-to-end
- Register Ralphy skill

## Security

- Per-user API keys (from Vault)
- Session ownership validation
- Rate limiting per user
- No sensitive data in messages
- Audit logging for skill actions

## Testing

1. Start PicoClaw locally:
   ```bash
   cd services/picoclaw
   docker build -t picoclaw .
   docker run -p 8080:8080 picoclaw
   ```

2. Test client:
   ```bash
   curl http://localhost:8080/health
   ```

3. Test in UI:
   - Navigate to /projects/[id]/agent
   - Send test message
   - Verify response streaming
