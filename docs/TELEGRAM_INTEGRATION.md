# Telegram Bot Integration Implementation Guide

## Overview
This guide covers setting up Telegram bot integration for MyVA platform notifications and PicoClaw agent interactions (US-089).

## Prerequisites
- Telegram account
- BotFather access
- Supabase project configured
- Environment variables set

## Step 1: Create Telegram Bot

1. Message @BotFather on Telegram
2. Send `/newbot` command
3. Follow prompts to name your bot
4. Save the bot token provided

## Step 2: Environment Configuration

Add to `.env.local`:
```bash
TELEGRAM_BOT_TOKEN=your_bot_token_here
TELEGRAM_WEBHOOK_SECRET=random_secret_string_here
```

## Step 3: Webhook Implementation

The webhook handler is located at `app/api/webhooks/telegram/route.ts`:

**Features:**
- Receives Telegram updates via POST
- Verifies webhook secret for security
- Links Telegram users to MyVA users via unique connection codes
- Forwards messages to PicoClaw when connected
- Sends notifications to users

**Connection Flow:**
1. User clicks "Connect Telegram" in Settings
2. System generates unique 6-digit code
3. User messages bot with `/start CODE`
4. Bot validates code and links accounts
5. Stores connection in `user_connections` table

## Step 4: Settings UI Integration

The Telegram connection UI is in Settings > Connections:

**Components:**
- Connection status indicator
- Unique connection code display
- "Open Telegram" button with deep link
- Disconnect button
- Instructions for connecting

## Database Schema

`user_connections` table entry:
```sql
{
  id: uuid,
  user_id: uuid (FK users),
  provider: 'telegram',
  provider_user_id: text (Telegram user ID),
  metadata: jsonb {
    username: string,
    first_name: string,
    chat_id: number
  },
  connected_at: timestamptz,
  revoked_at: timestamptz nullable
}
```

## Notification Types

Telegram notifications support:
- Deadline reminders (US-047)
- Streak notifications (US-057)
- Build job completion notifications
- Agent responses (when enabled)

## Implementation Status

⚠️ **Placeholder**: Full implementation requires deployed bot service.

**What's ready:**
- Database schema
- UI components in Settings
- API route structure
- Connection flow logic

**What's needed:**
- Deploy Telegram bot service
- Configure webhook URL with Telegram
- Test end-to-end connection flow

## Testing

1. Run bot locally with ngrok:
   ```bash
   ngrok http 3000
   ```

2. Set webhook:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -d "url=https://your-ngrok-url.ngrok.io/api/webhooks/telegram" \
     -d "secret_token=<YOUR_SECRET>"
   ```

3. Test connection flow in Settings

## Security Notes

- Webhook secret must be validated on every request
- Telegram user IDs are stored securely
- No sensitive data in Telegram messages
- Connection can be revoked at any time
- Rate limiting recommended for webhook endpoint
