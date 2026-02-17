# Instructions for Implementing MyVA Onboarding Wizard from Ralph JSON

## Overview
You will be implementing a comprehensive multi-step onboarding wizard for the MyVA platform using the provided `prd-myva-onboarding.json` file. This wizard includes:
- Quick Start path (minimal configuration)
- Full custom setup (all integrations)
- Multiple AI provider support with fallback
- Import/export configuration
- Cost estimation for providers
- "Test All" functionality
- MCP server environment variable substitution
- Configuration deletion

## Critical Context

### What MyVA Is
- MyVA is a personal assistant platform powered by an autonomous agent runtime called PicoClaw (internal implementation detail)
- The wizard collects credentials that get securely stored and injected at runtime into the agent
- Users should NEVER see the word "PicoClaw" - everything is branded as "MyVA"

### Technology Stack
- **Frontend**: Next.js 14+ (App Router), React, TypeScript, Tailwind CSS
- **Backend**: Next.js API routes, Supabase (PostgreSQL + Auth + Vault)
- **Agent Runtime**: PicoClaw (Go-based, runs in Docker container)
- **Security**: Supabase Vault for encrypted secret storage

### Key Files You'll Work With
- `/app/onboarding/myva/**` - Wizard routes (create new)
- `/app/api/onboarding/myva/**` - API endpoints (create new)
- `/lib/picoclaw-client.ts` - Agent runtime client (modify)
- `/app/api/agent/chat/route.ts` - Agent chat endpoint (modify)
- `/app/dashboard/settings/page.tsx` - Settings page (modify)
- `/app/auth/page.tsx` - Auth page (modify for redirect)
- `/supabase/migrations/066_setup_vault_helpers.sql` - Vault helpers (already exists)

## Ralph Execution Method

### CRITICAL: Single-Session Sequential Execution
You MUST execute all 35 user stories in **strict sequential order** in **one continuous session**. Ralph is designed for continuous autonomous development, not interactive human Q&A.

**DO NOT:**
- Ask questions or request clarification mid-execution
- Stop after partial completion
- Skip stories or change the order
- Break between stories to wait for human feedback

**DO:**
- Execute all stories sequentially: US-001 → US-002 → ... → US-035
- Update `progress.txt` after completing each story
- Mark stories as `"passes": true` in `prd.json` after verification
- Continue immediately to the next story without pausing
- Use your best judgment when PRD details are ambiguous (document decisions in progress.txt)

### Story Completion Checklist (for EACH story)
1. Read the story acceptance criteria
2. Implement the changes
3. Verify all acceptance criteria are met
4. Run `npm run typecheck` (MUST pass)
5. For UI stories: Use dev-browser skill to verify in browser
6. Update `progress.txt` with completion notes
7. Mark story `"passes": true` in `prd.json`
8. Continue immediately to next story

## Data Model & Storage Architecture

### Supabase Vault (Secrets)
Store ALL sensitive credentials using existing Vault RPCs:
```typescript
// Store a secret
await supabase.rpc('store_api_key', {
  user_id: auth.uid(),
  key_name: 'myva_provider_openrouter_api_key',
  key_value: userProvidedApiKey
});

// Check if secret exists (don't retrieve value)
await supabase.rpc('has_api_key', {
  user_id: auth.uid(),
  key_name: 'myva_provider_openrouter_api_key'
});

// Retrieve secret value
await supabase.rpc('get_api_key', {
  user_id: auth.uid(),
  key_name: 'myva_provider_openrouter_api_key'
});
```

### Key Naming Convention
Use this pattern for all secret keys:
- Providers: `myva_provider_{provider_name}_api_key` (e.g., `myva_provider_openrouter_api_key`)
- Channels: `myva_channel_{channel_name}_token` (e.g., `myva_channel_telegram_token`)
- Web Tools: `myva_tool_{tool_name}_api_key` (e.g., `myva_tool_brave_api_key`)
- MCP env vars: `myva_mcp_{server_name}_{var_name}` (e.g., `myva_mcp_example_server_api_key`)

### profiles.settings.myva (Non-Secret Config)
Store non-secret configuration in the existing `profiles.settings` JSONB column:
```json
{
  "myva": {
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
      "brave": {
        "enabled": false,
        "max_results": 10
      },
      "duckduckgo": {
        "enabled": false,
        "max_results": 10
      }
    },
    "channels": {
      "telegram": {
        "enabled": false,
        "allow_from": []
      },
      "discord": {
        "enabled": false,
        "allow_from": []
      },
      "slack": {
        "enabled": false,
        "allow_from": []
      }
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
}
```

## Quick Start vs Custom Setup

### Quick Start Path
- **Route**: `/onboarding/myva/quick-start`
- **Purpose**: Get users operational in <2 minutes
- **Flow**:
  1. Single page with OpenRouter API key input
  2. Test connection button
  3. On success: save with sensible defaults
  4. Redirect to dashboard with success message
- **Defaults**:
  - Provider: openrouter
  - Model: anthropic/claude-sonnet-4
  - Temperature: 0.7
  - Max tokens: 4096
  - quick_start: true flag set
- **No additional steps**: Skips web tools, channels, MCP entirely

### Custom Setup Path
- **Route**: `/onboarding/myva` → multi-step flow
- **Purpose**: Full configuration with all options
- **Flow**:
  1. Step 1: Choose sections (Providers, Web Tools, Channels, MCP)
  2. Steps 2-5: Configure selected sections
  3. Step 6: Review & Test All → Save
- **All sections optional** except AI Providers (strongly recommended)

## Multiple AI Providers

### Provider Configuration
Users can configure multiple providers simultaneously:
```typescript
providers: [
  {
    name: "openrouter",
    primary: true,  // ← Only one can be primary
    model: "anthropic/claude-sonnet-4",
    base_url: null,
    proxy: null
  },
  {
    name: "openai",
    primary: false,  // ← Secondary/fallback
    model: "gpt-4",
    base_url: null,
    proxy: null
  }
]
```

### Fallback Logic
When agent chat fails with primary provider:
1. Try primary provider first
2. If error, try next non-primary provider
3. Continue through all providers until success
4. If all fail, return error to user

### UI Pattern
- Checkboxes for provider selection (not radio buttons)
- Each selected provider gets its own configuration section
- Radio buttons across providers to select which is "Primary"
- All get tested independently with "Test Connection" buttons

## Cost Estimation

### Provider Pricing Data
Hardcode pricing for common providers:
```typescript
const PROVIDER_PRICING = {
  openrouter: {
    // Try to fetch dynamic pricing from OpenRouter API
    // Fallback to estimates if API unavailable
  },
  openai: {
    'gpt-4': { input: 0.03, output: 0.06 },  // per 1K tokens
    'gpt-3.5-turbo': { input: 0.0005, output: 0.0015 }
  },
  anthropic: {
    'claude-sonnet-4': { input: 0.003, output: 0.015 },
    'claude-opus-4': { input: 0.015, output: 0.075 }
  }
};
```

### Display Format
- Show per-provider: "$0.003 per 1K input tokens, $0.015 per 1K output tokens"
- Show example calculation: "Example: 1000 messages/month ≈ $15-30"
- Use tooltip to explain: "Based on average of 500 tokens per message. Actual costs vary."
- On Review page: Show total estimated monthly cost across all providers

## Test All Functionality

### Implementation Pattern
```typescript
async function testAll(configurations: Config[]) {
  const tests = configurations.map(config => ({
    name: config.name,
    promise: fetch(`/api/onboarding/myva/test/${config.type}`, {
      method: 'POST',
      body: JSON.stringify(config.data)
    })
  }));
  
  const results = await Promise.allSettled(
    tests.map(t => t.promise)
  );
  
  return results.map((result, i) => ({
    name: tests[i].name,
    success: result.status === 'fulfilled' && result.value.ok,
    message: result.status === 'fulfilled' 
      ? await result.value.json() 
      : { success: false, message: 'Test failed' }
  }));
}
```

### UI Updates
- Progress indicator: "Testing 3 of 7..."
- Real-time updates: Each section shows ✓ or ✗ as tests complete
- Final summary: "6 of 7 tests passed. Review failures below."
- Allow save even with failures, but require acknowledgment

## MCP Environment Variable Substitution

### Detection Pattern
```typescript
function detectEnvVars(command: string, args: string[]): string[] {
  const pattern = /\$\{([A-Z_]+)\}/g;
  const allText = [command, ...args].join(' ');
  const matches = [...allText.matchAll(pattern)];
  return [...new Set(matches.map(m => m[1]))];
}
```

### Storage Pattern
For MCP server "example-server" with `--api-key=${API_KEY}`:
- Store command/args as-is in `profiles.settings.myva.mcp.servers`
- Store env var names: `env_vars: ["API_KEY"]`
- Prompt user for actual API_KEY value
- Store in Vault as: `myva_mcp_example_server_api_key`

### Runtime Substitution
```typescript
async function resolveMCPEnvVars(server: MCPServer, userId: string) {
  const resolved = { ...server };
  
  for (const varName of server.env_vars) {
    const vaultKey = `myva_mcp_${server.name}_${varName.toLowerCase()}`;
    const value = await supabase.rpc('get_api_key', {
      user_id: userId,
      key_name: vaultKey
    });
    
    // Substitute in command and args
    const pattern = new RegExp(`\\$\\{${varName}\\}`, 'g');
    resolved.command = resolved.command.replace(pattern, value.data);
    resolved.args = resolved.args.map(arg => 
      arg.replace(pattern, value.data)
    );
  }
  
  return resolved;
}
```

## Import/Export Configuration

### Export Format
```json
{
  "version": "1.0",
  "exported_at": "2025-02-17T10:30:00Z",
  "myva": {
    "quick_start": false,
    "enabled_sections": { ... },
    "agents": {
      "defaults": { ... },
      "providers": [
        {
          "name": "openrouter",
          "primary": true,
          "model": "anthropic/claude-sonnet-4",
          "api_key": "REDACTED"  // ← Secrets marked as REDACTED
        }
      ]
    },
    "web_tools": { ... },
    "channels": { ... },
    "mcp": {
      "servers": [
        {
          "name": "example",
          "command": "/usr/bin/server",
          "args": ["--api-key=${API_KEY}"],
          "env_vars": {
            "API_KEY": "REDACTED"  // ← MCP secrets also REDACTED
          }
        }
      ]
    }
  }
}
```

### Import Flow
1. User selects JSON file
2. Validate structure (check version, required fields)
3. Show preview modal:
   - "Will update: 2 providers, 1 web tool"
   - "Will add: 1 MCP server"
   - "Secrets marked as REDACTED will not be imported (you'll need to reconfigure these)"
4. User confirms
5. Merge imported config with existing:
   - Keep existing secrets unless new values provided
   - Replace non-secret values with imported ones
   - Add new items, don't delete existing unless explicitly removed

## Delete Configuration

### Deletion Process
1. User clicks "Delete Configuration" in settings danger zone
2. Show warning dialog:
   - "This will permanently delete all MyVA configuration"
   - "Including: API keys, tokens, provider settings, and preferences"
   - "This action cannot be undone"
   - Require typing "DELETE" to confirm
3. On confirm:
   - Query all Vault keys with `myva_` prefix
   - Delete each key individually
   - Set `profiles.settings.myva` to `null`
   - Show success: "Configuration deleted. You can start fresh anytime."
4. After deletion:
   - Dashboard shows onboarding banner
   - Settings shows "Not configured" status
   - "Re-configure MyVA" button available

### API Endpoint
```typescript
// DELETE /api/onboarding/myva
export async function DELETE(req: Request) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  // Get all Vault keys for this user (if there's a way to list them)
  // Otherwise, delete known key patterns
  const keyPatterns = [
    'myva_provider_',
    'myva_channel_',
    'myva_tool_',
    'myva_mcp_'
  ];
  
  // Delete each known key type
  // (You may need to track keys or enumerate them)
  
  // Clear settings
  await supabase
    .from('profiles')
    .update({ settings: { ...settings, myva: null } })
    .eq('id', user.id);
  
  return Response.json({ success: true });
}
```

## PicoClaw Integration Details

### Environment Variable Injection
PicoClaw uses environment variables for configuration. The runtime approach:
1. User config stored in Supabase (Vault + profiles.settings.myva)
2. At runtime (when agent chat happens), fetch user's config
3. Build env vars object mapping to PicoClaw's expected format
4. Inject via Docker exec: `docker exec <container> env KEY=val KEY2=val2 picoclaw agent ...`

### PicoClaw Environment Variable Format
PicoClaw expects environment variables in this format:
```bash
PICOCLAW_PROVIDERS_OPENROUTER_API_KEY=sk-or-v1-...
PICOCLAW_PROVIDERS_OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
PICOCLAW_AGENTS_DEFAULTS_MODEL=anthropic/claude-sonnet-4
PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE=0.7
PICOCLAW_AGENTS_DEFAULTS_MAX_TOKENS=4096
PICOCLAW_TOOLS_WEB_BRAVE_API_KEY=BSA...
PICOCLAW_CHANNELS_TELEGRAM_TOKEN=123456:ABC-DEF...
```

Reference: `services/picoclaw/pkg/config/config.go` (check this file for exact env var names)

### Multiple Provider Support
For multiple providers, pass all configured providers but designate primary:
```typescript
const envVars = {
  // Primary provider
  'PICOCLAW_PROVIDERS_OPENROUTER_API_KEY': primaryKey,
  'PICOCLAW_AGENTS_DEFAULTS_PROVIDER': 'openrouter',
  'PICOCLAW_AGENTS_DEFAULTS_MODEL': primaryModel,
  
  // Secondary providers (for fallback)
  'PICOCLAW_PROVIDERS_OPENAI_API_KEY': secondaryKey,
  'PICOCLAW_FALLBACK_PROVIDERS': JSON.stringify(['openai', 'anthropic'])
};
```

### PicoClawClient Update Pattern
You'll modify `lib/picoclaw-client.ts`:
```typescript
class PicoClawClient {
  async sendMessage(
    message: string,
    conversationId?: string,
    envOverrides?: Record<string, string> // NEW parameter
  ) {
    // Build command with env vars injected
    const envPrefix = envOverrides 
      ? Object.entries(envOverrides)
          .map(([k, v]) => `${k}=${v}`)
          .join(' ')
      : '';
    
    const cmd = `docker exec picoclaw env ${envPrefix} picoclaw agent ...`;
    // Execute command
  }
}
```

Then in `app/api/agent/chat/route.ts`:
```typescript
export async function POST(req: Request) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  // Load user's MyVA config
  const { data: profile } = await supabase
    .from('profiles')
    .select('settings')
    .eq('id', user.id)
    .single();
  
  const myvaConfig = profile?.settings?.myva;
  
  // Handle Quick Start
  if (myvaConfig?.quick_start) {
    const key = await supabase.rpc('get_api_key', {
      user_id: user.id,
      key_name: 'myva_provider_openrouter_api_key'
    });
    
    const envOverrides = {
      'PICOCLAW_PROVIDERS_OPENROUTER_API_KEY': key.data,
      'PICOCLAW_AGENTS_DEFAULTS_MODEL': 'anthropic/claude-sonnet-4',
      // ... defaults
    };
    
    return sendToAgent(message, envOverrides);
  }
  
  // Handle multiple providers
  const primaryProvider = myvaConfig.agents.providers.find(p => p.primary);
  const secondaryProviders = myvaConfig.agents.providers.filter(p => !p.primary);
  
  // Fetch all provider keys
  const providerKeys = await Promise.all(
    myvaConfig.agents.providers.map(p => 
      supabase.rpc('get_api_key', {
        user_id: user.id,
        key_name: `myva_provider_${p.name}_api_key`
      })
    )
  );
  
  // Build env vars with all providers
  const envOverrides = {
    [`PICOCLAW_PROVIDERS_${primaryProvider.name.toUpperCase()}_API_KEY`]: providerKeys[0].data,
    'PICOCLAW_AGENTS_DEFAULTS_MODEL': primaryProvider.model,
    'PICOCLAW_AGENTS_DEFAULTS_TEMPERATURE': String(myvaConfig.agents.defaults.temperature),
    // ... add secondary providers for fallback
  };
  
  try {
    // Try primary provider first
    const response = await client.sendMessage(message, conversationId, envOverrides);
    return Response.json(response);
  } catch (error) {
    // Implement fallback to secondary providers
    for (const secondary of secondaryProviders) {
      try {
        const fallbackEnv = {
          ...envOverrides,
          [`PICOCLAW_PROVIDERS_${secondary.name.toUpperCase()}_API_KEY`]: getKeyForProvider(secondary),
          'PICOCLAW_AGENTS_DEFAULTS_MODEL': secondary.model
        };
        
        const response = await client.sendMessage(message, conversationId, fallbackEnv);
        return Response.json(response);
      } catch {
        continue; // Try next provider
      }
    }
    
    // All providers failed
    return Response.json({ error: 'All configured providers failed' }, { status: 500 });
  }
}
```

## Testing & Validation Endpoints

### Test Endpoint Pattern
Each test endpoint should:
1. Accept credentials in request body (NOT from saved config)
2. Make a real API call to validate credentials
3. Return structured response: `{success: boolean, message: string, details?: any}`
4. Provide specific error messages for common failures
5. Timeout after 10 seconds

Example (OpenRouter):
```typescript
// app/api/onboarding/myva/test/openrouter/route.ts
export async function POST(req: Request) {
  const { apiKey, model } = await req.json();
  
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  
  try {
    const response = await fetch('https://openrouter.ai/api/v1/models', {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://myva.app'
      },
      signal: controller.signal
    });
    
    clearTimeout(timeout);
    
    if (!response.ok) {
      if (response.status === 401) {
        return Response.json({
          success: false,
          message: 'Invalid API key. Please check and try again.'
        });
      }
      if (response.status === 429) {
        return Response.json({
          success: false,
          message: 'Rate limit exceeded. Try again in a moment.'
        });
      }
      return Response.json({
        success: false,
        message: `API error (${response.status}). Please try again.`
      });
    }
    
    const data = await response.json();
    return Response.json({
      success: true,
      message: 'Connection successful!',
      details: { modelCount: data.data?.length }
    });
  } catch (error) {
    clearTimeout(timeout);
    
    if (error.name === 'AbortError') {
      return Response.json({
        success: false,
        message: 'Connection timeout. Please check your network and try again.'
      });
    }
    
    return Response.json({
      success: false,
      message: 'Network error. Please check your connection.',
      details: { error: error.message }
    });
  }
}
```

## UI/UX Guidelines

### Wizard Navigation Flow
```
Landing: Quick Start vs Custom Setup
  ↓
Quick Start Path:
  → /onboarding/myva/quick-start
  → Enter OpenRouter key
  → Test & Save
  → Dashboard
  
Custom Setup Path:
  Step 1: Choose sections
     ↓
  Step 2: AI Providers (if selected, multiple allowed)
     ↓
  Step 3: Web Tools (if selected)
     ↓
  Step 4: Channels (if selected)
     ↓
  Step 5: MCP Servers (if selected)
     ↓
  Step 6: Review & Test All → Save
     ↓
  Dashboard
```

### Component Reuse
- Use existing UI components from `components/ui/`
- Match existing MyVA styling and branding
- Follow accessibility best practices (labels, ARIA, keyboard nav)
- Responsive design: mobile-first, works on all screen sizes

### Password Field Pattern
```tsx
const [showPassword, setShowPassword] = useState(false);

<div className="relative">
  <input
    type={showPassword ? 'text' : 'password'}
    value={apiKey}
    onChange={(e) => setApiKey(e.target.value)}
    className="pr-10"
  />
  <button
    type="button"
    onClick={() => setShowPassword(!showPassword)}
    className="absolute right-2 top-1/2 -translate-y-1/2"
  >
    {showPassword ? <EyeOff /> : <Eye />}
  </button>
</div>
```

### Test Button Pattern with Loading
```tsx
const [testing, setTesting] = useState(false);
const [testResult, setTestResult] = useState<{success: boolean, message: string} | null>(null);

async function handleTest() {
  setTesting(true);
  setTestResult(null);
  
  try {
    const response = await fetch('/api/onboarding/myva/test/openrouter', {
      method: 'POST',
      body: JSON.stringify({ apiKey, model })
    });
    
    const result = await response.json();
    setTestResult(result);
  } catch (error) {
    setTestResult({
      success: false,
      message: 'Failed to test connection'
    });
  } finally {
    setTesting(false);
  }
}

<button onClick={handleTest} disabled={testing || !apiKey}>
  {testing ? (
    <>
      <Spinner className="mr-2" />
      Testing...
    </>
  ) : (
    'Test Connection'
  )}
</button>

{testResult && (
  <div className={testResult.success ? 'text-green-600' : 'text-red-600'}>
    {testResult.success ? '✓' : '✗'} {testResult.message}
  </div>
)}
```

### Test All Progress Pattern
```tsx
const [testProgress, setTestProgress] = useState({ current: 0, total: 0 });

async function handleTestAll() {
  const configs = getAllConfigurations();
  setTestProgress({ current: 0, total: configs.length });
  
  for (let i = 0; i < configs.length; i++) {
    setTestProgress({ current: i + 1, total: configs.length });
    await testConfiguration(configs[i]);
  }
}

{testProgress.total > 0 && (
  <div className="flex items-center gap-2">
    <Spinner />
    <span>Testing {testProgress.current} of {testProgress.total}...</span>
    <ProgressBar value={testProgress.current} max={testProgress.total} />
  </div>
)}
```

## Common Pitfalls to Avoid

1. **Don't expose secrets in responses**: Never return actual secret values from APIs. Use booleans or "configured" indicators.

2. **Don't skip typecheck**: Every story must pass `npm run typecheck` before marking complete.

3. **Don't forget browser verification**: UI stories must be verified in browser using dev-browser skill.

4. **Don't hardcode**: Use environment variables and user config, not hardcoded credentials.

5. **Don't break existing functionality**: This is a complex codebase transformation (forked from MindShift). Make surgical changes.

6. **Don't ask questions**: Ralph is autonomous. Make reasonable decisions and document them in progress.txt.

7. **Don't ignore Quick Start**: It's a critical path that must work independently from Custom Setup.

8. **Don't forget provider fallback**: Multiple providers must actually provide fallback capability, not just store multiple configs.

9. **Don't skip cost estimation**: Users need to understand pricing before committing.

10. **Don't make Test All blocking**: Users should be able to save even if some tests fail (with acknowledgment).

## Progress Tracking

After completing each story, update `progress.txt`:

```
# MyVA Onboarding Wizard Implementation Progress

## Session Started: 2025-02-17 10:30

### ✅ US-001: Create wizard routing structure
- Created all 7 wizard routes (including /quick-start)
- Added auth middleware protection
- Routes tested in browser
- Typecheck passes

### ✅ US-002: Create Vault helper RPCs
- Verified existing Vault RPCs
- Documented naming convention including MCP env vars
- Tested with example keys
- Typecheck passes

### ✅ US-015: Implement Quick Start flow
- Single-page OpenRouter setup
- Test connection works
- Saves with defaults
- Redirects to dashboard with success message
- Typecheck passes
- Verified in browser

### 🔄 US-016: Multiple providers UI (IN PROGRESS)
- Checkboxes implemented for provider selection
- Working on primary provider radio buttons
...
```

And mark completed stories in `prd.json`:
```json
{
  "id": "US-001",
  "title": "Create wizard routing structure",
  "passes": true,  // ← Update this
  "notes": "Completed 2025-02-17 11:15. Added /quick-start route."
}
```

## Expected Timeline

Based on story complexity:
- **Setup stories (US-001 to US-012)**: 3-4 hours (backend/API setup, test endpoints)
- **Quick Start (US-014 to US-015)**: 1 hour (simple flow)
- **Custom Setup UI (US-016 to US-021)**: 5-7 hours (complex multi-provider, cost estimation, Test All)
- **Polish (US-022 to US-026)**: 2-3 hours (validation, styling, loading states)
- **Integration (US-027 to US-029)**: 2 hours (auth redirect, dashboard, settings)
- **Advanced features (US-030 to US-035)**: 3-5 hours (import/export, delete, multi-provider runtime, MCP env vars)

**Total estimated time**: 16-22 hours of focused autonomous development

## Success Criteria

The wizard is complete when:
1. All 35 stories marked `"passes": true`
2. `npm run typecheck` passes with no errors
3. Quick Start flow gets users operational in <2 minutes
4. Custom Setup supports multiple providers with fallback
5. Test All validates all configurations in parallel
6. Cost estimates display for each provider
7. Import/export configuration works correctly
8. Delete configuration completely removes all data
9. MCP env var substitution works at runtime
10. New users redirected to wizard after signup
11. Dashboard shows banner if onboarding incomplete
12. Settings page has full configuration management
13. Agent chat route uses per-user credentials with provider fallback
14. Browser verification confirms all UI works as expected

## Final Notes

- This is a **single-session execution**. No pausing, no questions.
- Follow the dependency order strictly (schema → backend → UI)
- Document decisions in progress.txt if PRD is ambiguous
- Make the implementation work; perfection can come later
- The goal is a functional, comprehensive onboarding wizard with all features
- Quick Start must be exceptionally simple and fast
- Multiple provider support must include actual fallback logic
- Cost estimates help users make informed decisions
- Import/export enables configuration portability

Good luck! 🚀
