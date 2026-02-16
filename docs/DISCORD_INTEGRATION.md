# Discord Bot Integration Implementation Guide

## Overview
Discord bot integration for MyVA platform notifications and PicoClaw agent interactions (US-090).

## Prerequisites
- Discord account  
- Discord Developer Portal access
- Supabase project configured
- Environment variables set

## Step 1: Create Discord Application

1. Go to https://discord.com/developers/applications
2. Click "New Application"
3. Name your application "MyVA Bot"
4. Navigate to "Bot" section
5. Click "Add Bot"
6. Save bot token
7. Enable "Message Content Intent" under Privileged Gateway Intents

## Step 2: Environment Configuration

Add to `.env.local`:
```bash
DISCORD_BOT_TOKEN=your_bot_token_here
DISCORD_CLIENT_ID=your_client_id_here
DISCORD_CLIENT_SECRET=your_client_secret_here
DISCORD_WEBHOOK_SECRET=random_secret_string_here
```

## Step 3: Bot Implementation

The Discord bot handler is at `app/api/webhooks/discord/route.ts`:

**Features:**
- Receives Discord interactions via POST
- Verifies request signatures
- Links Discord users to MyVA users via unique codes
- Forwards DMs to PicoClaw agent
- Sends notifications to users

**Connection Flow:**
1. User clicks "Connect Discord" in Settings
2. System generates unique 6-digit code
3. User DMs bot with: `!connect CODE`
4. Bot validates code and links accounts
5. Stores connection in `user_connections` table

## Step 4: Settings UI Integration

Discord connection UI in Settings > Connections:

**Components:**
- Connection status (connected/disconnected)
- Unique connection code display
- Bot invite link button
- Disconnect button
- Setup instructions

## Database Schema

`user_connections` table entry:
```sql
{
  id: uuid,
  user_id: uuid (FK users),
  provider: 'discord',
  provider_user_id: text (Discord user ID),
  metadata: jsonb {
    username: string,
    discriminator: string,
    avatar: string,
    dm_channel_id: string
  },
  connected_at: timestamptz,
  revoked_at: timestamptz nullable
}
```

## Bot Commands

Supported commands:
- `!connect CODE` - Link Discord to MyVA account
- `!disconnect` - Unlink Discord account
- `!help` - Show available commands
- `!status` - Show connection status

## Notification Types

Discord DM notifications for:
- Deadline reminders (US-047)
- Streak updates (US-057)
- Build job status updates
- Agent responses (PicoClaw integration)

## Discord Interactions

The bot uses Discord's interactions API:
- Application commands (slash commands)
- Button interactions
- Message components

## Implementation Status

⚠️ **Placeholder**: Full implementation requires deployed bot service.

**What's ready:**
- Database schema
- UI components in Settings
- API route structure
- Connection flow design

**What's needed:**
- Deploy Discord bot process
- Register application commands
- Test DM flow
- Configure OAuth redirect URIs

## Testing

1. Invite bot to your server:
   ```
   https://discord.com/api/oauth2/authorize?client_id=<CLIENT_ID>&permissions=2048&scope=bot%20applications.commands
   ```

2. Test connection flow locally

3. Verify webhook signature validation

## Security Notes

- Request signatures must be verified
- Discord user IDs stored securely
- DM permissions required
- Connection revocable anytime
- Rate limiting per Discord API guidelines
- No sensitive data in Discord messages

## Rate Limits

Discord API rate limits:
- 50 requests per second per bot
- 5 DMs per second
- Global rate limit: respect 429 responses

## Error Handling

- Invalid signatures: 401 Unauthorized
- Unknown interactions: 404 Not Found
- Rate limits: exponential backoff
- DM failures: fallback to web notifications
