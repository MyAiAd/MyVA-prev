# PRD: MyVA Onboarding Wizard

## Introduction

The MyVA onboarding wizard is a multi-step configuration flow that collects and securely stores all API keys, tokens, and preferences needed for the autonomous agent system to function. Without completing this wizard, users cannot use MyVA's core autonomous agent capabilities. The wizard appears immediately after signup and can be re-run from settings at any time.

This is **not** a product tour or educational experience—it's a focused credential collection and validation workflow that gets users from signup to a fully operational autonomous agent system.

## Goals

- Collect and securely store all API keys and tokens needed for MyVA to operate
- Validate credentials before saving to prevent configuration errors
- Provide clear, actionable error messages when validation fails
- Allow users to skip sections but clearly communicate impact on functionality
- Support re-running the wizard from settings to update credentials
- Never expose "PicoClaw" terminology to users (implementation detail)
- Store secrets in Supabase Vault and non-secrets in `profiles.settings.myva`
- Offer Quick Start path for users who want minimal configuration
- Support multiple AI providers with automatic fallback capability
- Enable import/export of configuration for backup and sharing
- Show cost estimates to help users understand pricing implications
- Provide comprehensive testing with "Test All" functionality
- Support environment variable substitution in MCP server configurations

## User Stories

### US-001: Create wizard routing structure
**Description:** As a developer, I need a multi-step wizard route structure so users can navigate through configuration steps.

**Acceptance Criteria:**
- [ ] Create `/onboarding/myva` route (Step 1: What do you need?)
- [ ] Create `/onboarding/myva/providers` route (Step 2: AI Providers)
- [ ] Create `/onboarding/myva/web-tools` route (Step 3: Web Search Tools)
- [ ] Create `/onboarding/myva/channels` route (Step 4: Communication Channels)
- [ ] Create `/onboarding/myva/mcp` route (Step 5: MCP Servers)
- [ ] Create `/onboarding/myva/review` route (Step 6: Review & Save)
- [ ] All routes protected by auth middleware
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-002: Implement Step 1 - Section selection
**Description:** As a user, I want to choose which sections to configure so I can focus on what I need.

**Acceptance Criteria:**
- [ ] Checkboxes for: AI Providers (recommended), Web Tools, Communication Channels, MCP Servers
- [ ] AI Providers checkbox is checked by default and visually emphasized as recommended
- [ ] Clear explanation: "AI Providers required for autonomous agent functionality. All others optional."
- [ ] "Continue" button navigates to first selected section or Review if none selected
- [ ] Selected sections stored in component state for wizard flow
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-003: Implement Step 2 - AI Provider configuration
**Description:** As a user, I want to configure AI provider credentials so MyVA can access language models.

**Acceptance Criteria:**
- [ ] Provider selection dropdown: OpenRouter (recommended), OpenAI, Anthropic, Custom
- [ ] For each selected provider: API key input (password field with show/hide toggle)
- [ ] Optional fields: API base URL, proxy URL
- [ ] Default model selection dropdown (populated from provider's available models)
- [ ] Default settings: max_tokens (slider/input), temperature (slider 0-1)
- [ ] "Test Connection" button for each configured provider
- [ ] Test validates API key and shows success/error message with specific details
- [ ] Visual indicator of which providers are configured and tested
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-004: Implement Step 3 - Web Tools configuration
**Description:** As a user, I want to configure web search tools so MyVA can search the internet.

**Acceptance Criteria:**
- [ ] Brave Search: toggle + API key input + max_results setting (default 10)
- [ ] DuckDuckGo: toggle + max_results setting (no API key required)
- [ ] "Test Connection" button for Brave (validates API key with actual search)
- [ ] Test shows success with sample results count or error with specific message
- [ ] Visual indicator of which tools are configured and tested
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-005: Implement Step 4 - Communication Channels configuration
**Description:** As a user, I want to configure communication channels so MyVA can interact on various platforms.

**Acceptance Criteria:**
- [ ] Accordion UI with sections for: Telegram, Discord, Slack, Email
- [ ] Each channel has: enable toggle, required credentials, optional allow_from list
- [ ] Telegram: bot token, webhook settings
- [ ] Discord: bot token, webhook settings
- [ ] Slack: bot token, signing secret, webhook settings
- [ ] Email: SMTP settings (host, port, username, password)
- [ ] "Test Connection" button for each enabled channel
- [ ] Test validates credentials and shows success/error with specific details
- [ ] Visual indicator of which channels are configured and tested
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-006: Implement Step 5 - MCP Servers configuration
**Description:** As a user, I want to configure MCP servers so MyVA can use extended tool capabilities.

**Acceptance Criteria:**
- [ ] Warning banner: "Only add MCP servers from sources you trust"
- [ ] "Add Server" button opens server configuration dialog
- [ ] Server configuration form: name, transport (stdio/http), command+args OR url, enabled toggle
- [ ] List of configured servers with edit/delete actions
- [ ] Each server shows: name, transport type, enabled status
- [ ] Validation: stdio requires command, http requires url
- [ ] "Test Connection" button attempts to connect to each server
- [ ] Test shows success or error with specific connection details
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-007: Implement Step 6 - Review & Save
**Description:** As a user, I want to review all my configuration before saving so I can verify everything is correct.

**Acceptance Criteria:**
- [ ] Summary sections for each configured area (Providers, Web Tools, Channels, MCP)
- [ ] Secrets are masked (show "••••••••" with "configured" indicator)
- [ ] Non-secret settings displayed in full (models, max_results, etc.)
- [ ] Visual indicators for tested vs untested configurations
- [ ] Warning if AI Providers section is empty: "MyVA requires at least one AI provider"
- [ ] "Save & Finish" button (disabled if no AI provider configured)
- [ ] Loading state during save operation
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-008: Create API endpoint for saving wizard configuration
**Description:** As a developer, I need an API endpoint to save wizard configuration atomically.

**Acceptance Criteria:**
- [ ] Create `POST /api/onboarding/myva` endpoint
- [ ] Validate user authentication via createClient()
- [ ] Accept payload with providers, webTools, channels, mcp sections
- [ ] For each secret field: call `supabase.rpc('store_api_key', {user_id: auth.uid(), key_name, key_value})`
- [ ] Store non-secret config in `profiles.settings.myva` with structure: `{onboarded_at, enabled_sections, agents: {defaults}, gateway, channels, mcp: {servers}}`
- [ ] Transaction handling: rollback on any error
- [ ] Return success/error response (never return secrets)
- [ ] Typecheck passes

### US-009: Create API endpoint for checking configuration status
**Description:** As a developer, I need an API endpoint to check which credentials are configured.

**Acceptance Criteria:**
- [ ] Create `GET /api/onboarding/myva/status` endpoint
- [ ] Validate user authentication via createClient()
- [ ] Query `profiles.settings.myva.onboarded_at` to check if wizard completed
- [ ] For each possible secret key: call `supabase.rpc('has_api_key', {user_id: auth.uid(), key_name})` to check existence
- [ ] Return structure: `{onboarded: boolean, secrets: {provider_openrouter: boolean, provider_openai: boolean, ...}}`
- [ ] Never return actual secret values
- [ ] Typecheck passes

### US-010: Implement test endpoints for each integration
**Description:** As a developer, I need test endpoints for validating credentials before saving.

**Acceptance Criteria:**
- [ ] Create `POST /api/onboarding/myva/test/openrouter` (reuse existing test-openrouter logic)
- [ ] Create `POST /api/onboarding/myva/test/openai`
- [ ] Create `POST /api/onboarding/myva/test/anthropic`
- [ ] Create `POST /api/onboarding/myva/test/brave`
- [ ] Create `POST /api/onboarding/myva/test/telegram`
- [ ] Create `POST /api/onboarding/myva/test/discord`
- [ ] Create `POST /api/onboarding/myva/test/slack`
- [ ] Create `POST /api/onboarding/myva/test/mcp` (accepts server config, attempts connection)
- [ ] Each endpoint accepts credentials in request body (not from saved config)
- [ ] Each endpoint returns `{success: boolean, message: string, details?: any}`
- [ ] Specific error messages for common failures (invalid key, network error, quota exceeded, etc.)
- [ ] Typecheck passes

### US-011: Redirect post-signup to wizard
**Description:** As a new user, I am redirected to the onboarding wizard immediately after signup.

**Acceptance Criteria:**
- [ ] Modify `app/auth/page.tsx` to redirect to `/onboarding/myva` after successful signup + tenant creation
- [ ] Existing users (upgrading, not new signups) still redirect to `/dashboard`
- [ ] Differentiate between signup and login in auth flow
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-012: Add dashboard guard for incomplete onboarding
**Description:** As a user who skipped onboarding, I see a persistent banner directing me to complete setup.

**Acceptance Criteria:**
- [ ] Dashboard layout checks `profiles.settings.myva.onboarded_at`
- [ ] If null or missing AI provider config: show prominent banner at top of dashboard
- [ ] Banner message: "Complete MyVA setup to enable autonomous agent features" with "Configure Now" button
- [ ] Banner dismissible per session (stores in sessionStorage, reappears next session)
- [ ] "Configure Now" button navigates to `/onboarding/myva`
- [ ] Banner does not appear if onboarding completed
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-013: Add "Re-run Setup Wizard" to settings
**Description:** As a user, I want to update my MyVA configuration from settings.

**Acceptance Criteria:**
- [ ] Add "MyVA Configuration" section to `app/dashboard/settings/page.tsx`
- [ ] Show summary of configured providers, tools, channels (count, not details)
- [ ] "Re-configure MyVA" button navigates to `/onboarding/myva`
- [ ] When re-running wizard, pre-populate existing non-secret values
- [ ] Secrets remain masked but show "configured" status
- [ ] User can update any section independently
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-014: Update PicoClawClient to use per-user configuration
**Description:** As a developer, I need PicoClawClient to inject user-specific environment variables.

**Acceptance Criteria:**
- [ ] Extend `PicoClawClient.sendMessage()` to accept `envOverrides?: Record<string, string>`
- [ ] Modify `buildCommand()` to construct env var list from overrides
- [ ] Format: `docker exec <container> env KEY1=val1 KEY2=val2 picoclaw agent ...`
- [ ] Support PicoClaw env var naming: `PICOCLAW_PROVIDERS_OPENROUTER_API_KEY`, `PICOCLAW_AGENTS_DEFAULTS_MODEL`, etc.
- [ ] Typecheck passes

### US-015: Update agent chat route to load user configuration
**Description:** As a user, when I chat with the agent, it uses my configured credentials.

**Acceptance Criteria:**
- [ ] In `app/api/agent/chat/route.ts`, load `profiles.settings.myva` for authenticated user
- [ ] Fetch required secrets from Vault: `get_api_key(auth.uid(), 'myva_provider_openrouter_api_key')` etc.
- [ ] Build env vars object from user config + secrets
- [ ] Map to PicoClaw env var names: provider keys, model defaults, tool configurations
- [ ] Pass env vars to `PicoClawClient.sendMessage()`
- [ ] Handle missing provider gracefully (error response, not crash)
- [ ] Typecheck passes

### US-016: Create Vault helper RPCs for wizard key names
**Description:** As a developer, I need Vault RPCs to store/retrieve wizard secrets.

**Acceptance Criteria:**
- [ ] Verify existing `store_api_key`, `get_api_key`, `has_api_key` RPCs work (already in migration 066)
- [ ] Document key naming convention: `myva_provider_{name}_api_key`, `myva_channel_{name}_token`, `myva_tool_{name}_api_key`
- [ ] Test storing and retrieving keys with wizard naming pattern
- [ ] Typecheck passes

### US-017: Handle wizard navigation and state management
**Description:** As a user, I can navigate freely through wizard steps and my selections persist.

**Acceptance Criteria:**
- [ ] Wizard state stored in React Context or useState at wizard root
- [ ] Each step can access and update wizard state
- [ ] "Back" button available on steps 2-6 (not on step 1)
- [ ] "Skip" button available on optional sections (Web Tools, Channels, MCP)
- [ ] Progress indicator shows current step (e.g., "Step 2 of 6")
- [ ] URL navigation works (can bookmark/refresh any step)
- [ ] Leaving wizard shows confirmation dialog: "Configuration not saved. Are you sure?"
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-018: Add loading and error states to wizard
**Description:** As a user, I see clear feedback during async operations.

**Acceptance Criteria:**
- [ ] Test buttons show loading spinner during validation
- [ ] Test buttons disabled during validation
- [ ] Success messages show with green checkmark icon
- [ ] Error messages show with red X icon and specific error text
- [ ] Save operation shows loading overlay on review page
- [ ] Network errors show user-friendly messages with retry option
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-019: Add wizard form validation
**Description:** As a user, I get immediate feedback on invalid inputs.

**Acceptance Criteria:**
- [ ] API key fields validate non-empty when provider enabled
- [ ] URL fields validate proper URL format (API base, proxy, webhook URLs)
- [ ] Port numbers validate numeric range (1-65535)
- [ ] Email addresses validate proper format (for allow_from lists)
- [ ] Max results validates positive integers
- [ ] Temperature validates 0-1 range
- [ ] Max tokens validates positive integers
- [ ] Validation errors show inline below fields
- [ ] "Continue" buttons disabled until current step valid
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-020: Style wizard with consistent UI
**Description:** As a user, the wizard feels polished and professional.

**Acceptance Criteria:**
- [ ] Consistent spacing and typography throughout wizard
- [ ] Clear visual hierarchy (headers, subheaders, body text)
- [ ] Form inputs use existing component library styles
- [ ] Password fields have show/hide toggle icon
- [ ] Checkboxes and toggles use consistent styling
- [ ] Buttons follow existing button variants (primary, secondary, outline)
- [ ] Responsive layout works on mobile, tablet, desktop
- [ ] Color scheme matches existing MyVA branding
- [ ] Accessibility: proper labels, ARIA attributes, keyboard navigation
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-029: Add Quick Start option to wizard
**Description:** As a new user, I want a "Quick Start" option so I can get started with minimal configuration.

**Acceptance Criteria:**
- [ ] Step 1 shows two paths: "Quick Start" and "Custom Setup"
- [ ] Quick Start path skips directly to OpenRouter API key input
- [ ] Quick Start uses sensible defaults: OpenRouter provider, claude-sonnet-4 model, temp=0.7, max_tokens=4096
- [ ] Quick Start saves minimal config and marks wizard complete
- [ ] Quick Start shows "You can customize settings later" message
- [ ] After Quick Start, user lands on dashboard with config banner hidden
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-030: Add import/export configuration feature
**Description:** As a power user, I want to import/export my configuration as JSON so I can share or backup settings.

**Acceptance Criteria:**
- [ ] Settings page has "Export Configuration" button
- [ ] Export downloads JSON file with non-secret config (secrets marked as "REDACTED")
- [ ] Export filename: `myva-config-YYYY-MM-DD.json`
- [ ] Settings page has "Import Configuration" button with file picker
- [ ] Import validates JSON structure before accepting
- [ ] Import shows preview of what will be changed
- [ ] Import preserves existing secrets unless explicitly provided in import file
- [ ] Import shows confirmation dialog before applying changes
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-031: Support multiple providers in wizard
**Description:** As a user, I want to configure multiple AI providers simultaneously so I have backup options.

**Acceptance Criteria:**
- [ ] AI Providers step allows selecting multiple providers (checkboxes not radio buttons)
- [ ] Each selected provider expands to show its configuration fields
- [ ] User can designate one provider as "primary/default"
- [ ] Each provider can be independently tested
- [ ] Review page shows all configured providers
- [ ] Non-default providers stored but marked as available alternatives
- [ ] Agent uses primary provider by default, can fall back to others on error
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-032: Add Delete Configuration option
**Description:** As a user, I want to delete my configuration and start fresh.

**Acceptance Criteria:**
- [ ] Settings page has "Delete MyVA Configuration" button in danger zone
- [ ] Click shows warning dialog: "This will delete all API keys, tokens, and settings. This cannot be undone."
- [ ] Dialog requires typing "DELETE" to confirm
- [ ] Confirmation deletes all Vault secrets with myva_ prefix
- [ ] Confirmation clears profiles.settings.myva
- [ ] After deletion, dashboard shows onboarding banner again
- [ ] After deletion, "Re-configure MyVA" button redirects to wizard
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-033: Show cost estimates for providers
**Description:** As a user, I want to see estimated costs for configured providers so I understand pricing.

**Acceptance Criteria:**
- [ ] AI Providers step shows cost estimate for each selected provider
- [ ] Cost shown as: input tokens, output tokens, per-request pricing
- [ ] Example calculation: "~$0.015 per 1000 tokens input, ~$0.075 per 1000 tokens output"
- [ ] OpenRouter shows dynamic pricing if available via API
- [ ] Cost info has tooltip: "Actual costs may vary. Check provider's pricing page."
- [ ] Review page shows total estimated monthly cost based on assumed usage
- [ ] Cost estimation uses realistic usage assumptions (e.g., 100 requests/day, 500 tokens avg)
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-034: Add Test All functionality to review page
**Description:** As a user, I want to test all configured services at once before saving.

**Acceptance Criteria:**
- [ ] Review page shows "Test All Configurations" button
- [ ] Click initiates parallel tests for all configured services
- [ ] Shows progress indicator: "Testing 1 of 5..."
- [ ] Each section updates with test result in real-time (green checkmark or red X)
- [ ] Failed tests show specific error message inline
- [ ] Option to "Skip Failed" or "Fix Issues" before saving
- [ ] "Save & Finish" button enabled only after Test All passes or user acknowledges failures
- [ ] Individual test buttons still available for re-testing specific items
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

### US-035: Support environment variables in MCP server configs
**Description:** As a user, I want to use environment variable substitution in MCP configs so I don't expose secrets.

**Acceptance Criteria:**
- [ ] MCP server configuration accepts ${VAR_NAME} syntax in command/args
- [ ] Help text explains: "Use ${SECRET_NAME} for sensitive values"
- [ ] When server config saved, ${VAR_NAME} tokens are identified
- [ ] For each ${VAR_NAME}, wizard prompts for actual value
- [ ] Actual values stored in Vault as myva_mcp_{server_name}_{var_name}
- [ ] At runtime, env vars are resolved before passing to MCP server
- [ ] Example: command "/usr/bin/server --api-key=${API_KEY}" stored, API_KEY value in Vault
- [ ] Review page shows substituted vars as "configured" (masked)
- [ ] Typecheck passes
- [ ] Verify in browser using dev-browser skill

## Functional Requirements

### Data Storage
- FR-1: Store secrets in Supabase Vault using `store_api_key(user_id, key_name, key_value)`
- FR-2: Store non-secret config in `profiles.settings.myva` JSONB column
- FR-3: Key naming convention: `myva_{category}_{service}_{field}` (e.g., `myva_provider_openrouter_api_key`)
- FR-4: Non-secret structure in `profiles.settings.myva`:
  ```json
  {
    "onboarded_at": "2025-02-17T10:30:00Z",
    "quick_start": false,
    "enabled_sections": {
      "providers": true,
      "web_tools": false,
      "channels": false,
      "mcp": false
    },
    "agents": {
      "defaults": {
        "provider": "openrouter",
        "model": "anthropic/claude-sonnet-4",
        "max_tokens": 4096,
        "temperature": 0.7,
        "max_tool_iterations": 10,
        "restrict_to_workspace": true
      },
      "providers": [
        {
          "name": "openrouter",
          "primary": true,
          "model": "anthropic/claude-sonnet-4",
          "base_url": null,
          "proxy": null
        },
        {
          "name": "openai",
          "primary": false,
          "model": "gpt-4",
          "base_url": null,
          "proxy": null
        }
      ]
    },
    "web_tools": {
      "brave": {"enabled": false, "max_results": 10},
      "duckduckgo": {"enabled": false, "max_results": 10}
    },
    "channels": {
      "telegram": {"enabled": false, "allow_from": []},
      "discord": {"enabled": false, "allow_from": []},
      "slack": {"enabled": false, "allow_from": []}
    },
    "mcp": {
      "servers": [
        {
          "name": "example-server",
          "transport": "stdio",
          "command": "/path/to/server",
          "args": ["--api-key=${API_KEY}"],
          "enabled": true,
          "env_vars": ["API_KEY"]
        }
      ]
    }
  }
  ```

### Wizard Flow
- FR-5: Step 1 (Selection) → Step 2-5 (only selected sections) → Step 6 (Review)
- FR-6: AI Providers section is always included in flow (checkbox pre-checked, emphasized)
- FR-7: Users can navigate backward through completed steps
- FR-8: Users can skip optional sections and return later
- FR-9: URL reflects current wizard step for bookmarking/refresh

### Validation
- FR-10: All credentials validated before allowing save on review page
- FR-11: Test endpoints validate credentials without persisting them
- FR-12: Test failures show specific error messages (not generic "failed")
- FR-13: Save operation atomic (all-or-nothing): if any secret fails to store, entire operation rolls back

### Integration
- FR-14: `PicoClawClient` accepts and applies `envOverrides` parameter
- FR-15: Agent chat route loads user config and secrets on each request
- FR-16: Environment variables formatted per PicoClaw convention:
  - `PICOCLAW_PROVIDERS_{PROVIDER}_API_KEY`
  - `PICOCLAW_PROVIDERS_{PROVIDER}_BASE_URL`
  - `PICOCLAW_AGENTS_DEFAULTS_MODEL`
  - `PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE`
  - `PICOCLAW_TOOLS_WEB_BRAVE_API_KEY`
  - `PICOCLAW_CHANNELS_{CHANNEL}_TOKEN`
  - `PICOCLAW_MCP_SERVERS` (JSON string)

### Post-Signup
- FR-17: New users redirected to `/onboarding/myva` after signup + tenant creation
- FR-18: Existing users (login, not signup) redirect to `/dashboard`
- FR-19: Dashboard shows persistent banner if `onboarded_at` is null or AI provider missing
- FR-20: Banner includes "Configure Now" button → `/onboarding/myva`

### Settings Integration
- FR-21: Settings page includes "MyVA Configuration" section
- FR-22: Shows summary: "3 providers configured, 1 web tool, 0 channels, 0 MCP servers"
- FR-23: "Re-configure MyVA" button → `/onboarding/myva`
- FR-24: When re-running wizard, pre-populate non-secret values from `profiles.settings.myva`
- FR-25: Secrets show as "configured" indicators, not actual values

### Quick Start
- FR-26: Quick Start path completes wizard with only OpenRouter key + defaults
- FR-27: Quick Start sets `quick_start: true` flag in settings
- FR-28: Quick Start skips all optional sections automatically

### Import/Export
- FR-29: Export creates JSON file with all non-secret config
- FR-30: Export marks secrets as "REDACTED" in exported JSON
- FR-31: Import validates JSON structure before accepting
- FR-32: Import shows preview and confirmation before applying

### Multiple Providers
- FR-33: Support multiple providers configured simultaneously
- FR-34: One provider marked as `primary: true` for default use
- FR-35: Agent runtime can fall back to secondary providers on primary failure
- FR-36: Each provider stores separate API key in Vault

### Configuration Management
- FR-37: "Delete Configuration" removes all `myva_*` keys from Vault
- FR-38: "Delete Configuration" clears `profiles.settings.myva`
- FR-39: Deletion requires typing "DELETE" to confirm

### Cost Estimates
- FR-40: Display per-provider pricing information during configuration
- FR-41: Show example monthly cost calculation on review page
- FR-42: Cost estimates use realistic usage assumptions (documented in UI)

### Testing
- FR-43: "Test All" button on review page tests all configured services in parallel
- FR-44: Individual test results update in real-time during Test All
- FR-45: Save button enabled after successful Test All or acknowledged failures

### MCP Environment Variables
- FR-46: MCP server configs support `${VAR_NAME}` syntax for env var substitution
- FR-47: Env var values stored separately in Vault as `myva_mcp_{server}_{var}`
- FR-48: At runtime, substitute env vars before starting MCP server

## Non-Goals (Out of Scope)

- No automatic credential discovery or OAuth flows (user must manually input keys)
- No credential rotation or expiration tracking
- No usage analytics or cost tracking for API calls
- No provider recommendation engine (just mark OpenRouter as recommended)
- No in-wizard documentation or help articles (keep focused on data entry)
- No credential sharing between users or workspaces
- No import/export of configuration
- No integration with password managers or credential vaults
- No support for custom provider types beyond the specified list
- No automated testing of MCP servers beyond basic connectivity
- No fallback/demo credentials or rate-limited shared API keys

## Design Considerations

### UI/UX
- Wizard uses full-screen layout (not modal) for focus and space
- Clean, minimal design matching existing MyVA aesthetic
- Each step fits on one screen without scrolling (except MCP server list if many)
- Primary actions (Continue, Save) always visible (sticky footer)
- Destructive actions (delete MCP server) require confirmation
- Password fields use monospace font when visible for easier verification
- Form inputs have generous padding/sizing for mobile usability

### Reusable Components
- Leverage existing input components from `components/ui/`
- Reuse badge/chip components for "configured" indicators
- Reuse alert/banner components for warnings and errors
- Adapt existing modal patterns for confirmation dialogs
- Use existing button variants for consistent styling

### Accessibility
- All form inputs have associated labels
- Error messages linked to inputs via ARIA
- Keyboard navigation works throughout wizard
- Focus management on step transitions
- Screen reader friendly status announcements
- Sufficient color contrast for all text and indicators

## Technical Considerations

### Dependencies
- Existing Supabase Vault helpers (`store_api_key`, `get_api_key`, `has_api_key` in migration 066)
- Existing PicoClawClient in `lib/picoclaw-client.ts`
- Existing OpenRouter test route pattern in `app/api/settings/test-openrouter/route.ts`
- PicoClaw config schema in `services/picoclaw/pkg/config/config.go`
- Docker exec capability for env var injection

### Security
- Never log or expose secrets in error messages or logs
- Secrets transmitted over HTTPS only
- Vault encryption at rest via Supabase
- Test endpoints accept credentials in request body (never persist without explicit save)
- CSRF protection via Supabase auth session
- Rate limiting on test endpoints to prevent abuse

### Performance
- Wizard loads quickly (no heavy data fetching on mount)
- Test operations timeout after 10 seconds
- Save operation completes in < 3 seconds for typical configuration
- No blocking operations on main thread
- Optimistic UI updates where safe

### Error Handling
- Network errors: "Unable to connect. Check your internet connection and try again."
- Invalid API key: "API key invalid or expired. Please verify and try again."
- Rate limit: "Rate limit exceeded. Try again in a few minutes."
- Server error: "Something went wrong on our end. Please try again."
- Validation errors: Specific per-field messages
- Save failures: Rollback and preserve user's entered data for retry

## Success Metrics

- **Primary:** 90%+ of new users complete wizard within first session
- **User Experience:** Users configure at least one AI provider in < 5 minutes
- **Reliability:** 99%+ success rate on save operation (no data loss)
- **Validation:** < 5% of users encounter errors after saving (credentials work)
- **Re-engagement:** Users who skip wizard return to complete it within 7 days
- **Support:** < 10% of new users contact support about configuration issues

## Additional Features (Based on Open Questions)

The following features have been confirmed for inclusion:

1. **Quick Start Option**: Include a "Quick Start" path that only asks for OpenRouter key and uses sensible defaults
2. **Import/Export Configuration**: Support importing configuration from JSON file for power users
3. **Multiple Providers**: Allow configuring multiple providers simultaneously in the wizard
4. **Delete Configuration**: Include "Delete My Configuration" option in settings to start fresh
5. **Cost Estimates**: Show estimated costs or usage limits for configured providers
6. **Test All Button**: Add "Test All" button on review page that validates all configurations at once
7. **Environment Variable Substitution**: Support environment variable substitution in MCP server configurations for secrets
8. **Single-User Only**: No multi-user workspace permissions needed (single-user configuration model)
