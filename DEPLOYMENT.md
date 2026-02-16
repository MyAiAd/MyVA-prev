# MyVA Deployment Guide

## PicoClaw Telegram Bot Setup

PicoClaw has built-in Telegram support via `pkg/channels/telegram.go`. No custom code is needed — just configuration.

### Prerequisites

- PicoClaw container running (`docker compose --profile gateway up -d` from `services/picoclaw/`)
- A Telegram account

### Step 1: Create a Telegram Bot

1. Open Telegram and search for **@BotFather**
2. Send `/newbot`
3. Choose a display name (e.g., "MyVA Agent")
4. Choose a username (must end in `bot`, e.g., `myva_agent_bot`)
5. BotFather will reply with a **bot token** like `123456789:ABCdefGHIjklMNOpqrSTUvwxYZ`
6. Copy the token

### Step 2: Get Your Telegram User ID

1. Search for **@userinfobot** on Telegram
2. Send it any message
3. It will reply with your user ID (a numeric string like `123456789`)
4. Copy the user ID

### Step 3: Configure PicoClaw

Edit `services/picoclaw/config/config.json`:

```json
{
  "channels": {
    "telegram": {
      "enabled": true,
      "token": "YOUR_BOT_TOKEN_FROM_BOTFATHER",
      "proxy": "",
      "allow_from": ["YOUR_TELEGRAM_USER_ID"]
    }
  }
}
```

- `enabled`: Set to `true` to activate the Telegram channel
- `token`: The bot token from BotFather
- `proxy`: Optional HTTP proxy for Telegram API (leave empty if not needed)
- `allow_from`: Array of Telegram user IDs allowed to interact with the bot. Only messages from these users will be processed.

### Step 4: Restart the Gateway

```bash
cd services/picoclaw
docker compose --profile gateway restart
```

### Step 5: Test the Bot

1. Open Telegram and search for your bot by its username
2. Send a message like "Hello"
3. The bot should respond via PicoClaw's agent using the configured model and skills

### Troubleshooting

- **Bot doesn't respond**: Check gateway logs with `docker compose --profile gateway logs -f`
- **"Unauthorized" errors**: Verify the bot token is correct
- **Messages ignored**: Ensure your Telegram user ID is in the `allow_from` array
- **Proxy issues**: If behind a firewall, set the `proxy` field to your HTTP proxy URL

### Security Notes

- The `allow_from` array acts as a whitelist. Only listed user IDs can interact with the bot.
- Never commit `config.json` to version control — it contains your bot token and API keys.
- The bot uses the same agent config (model, skills, workspace) as the web integration via `docker exec`.

## Services Overview

| Service | Access Method | Port | Notes |
|---------|--------------|------|-------|
| Next.js | HTTP (public) | 3000 | Web app, API routes |
| PicoClaw Gateway | `docker exec` | Internal only | No HTTP API for chat |
| Whisper (STT) | HTTP (internal) | 9000 | Speech-to-text |
| Kokoro (TTS) | HTTP (internal) | 8880 | Text-to-speech |
| Ralphy Worker | Internal | N/A | Polls Redis queue |
| Redis | Internal | 6379 | Ralphy job queue only |
