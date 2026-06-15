# Production Readiness Task List

This file contains exact, file-specific instructions for an AI coding agent (Claude Code or
Cursor) to bring this codebase to 100% production readiness. Work through P0 → P1 → P2 in
order. Each task names the exact file, line number, and the change required.

---

## P0 — BLOCKING (Complete before any release)

---

### TASK 1 — Create `.gitignore` at repo root

**Why:** No `.gitignore` exists. `.credentials.json`, `.env`, and `settings.local.json` could
be accidentally committed, leaking secrets.

**Action:** Create the file `/home/user/claude-code/.gitignore` with this exact content:

```
# Claude Code secrets and credentials
.credentials.json
.claude/settings.local.json
.env
.env.local
.env.*.local

# Build artifacts
dist/
*.js.map

# Logs
*.log
logs/

# Runtime
node_modules/
.bun/
```

---

### TASK 2 — Add libsecret support for Linux secure credential storage

**Why:** On Linux, API keys and OAuth tokens are stored in plaintext at
`~/.claude/.credentials.json` (chmod 600). The TODO at line 14 of
`src/utils/secureStorage/index.ts` acknowledges this is incomplete.

**Files to change:**

#### 2a. Create `src/utils/secureStorage/linuxSecretServiceStorage.ts`

This is a new file. Implement a `SecureStorage`-compatible object that:
- On read: calls `secret-tool lookup service claude-code username $USER` via `execFileNoThrow`
- On write: calls `secret-tool store --label="Claude Code Credentials" service claude-code username $USER` with JSON piped to stdin
- On delete: calls `secret-tool clear service claude-code username $USER`
- If `secret-tool` is not available (returns ENOENT), all methods return the appropriate
  failure value (`null` for read, `{ success: false }` for write/delete)
- Match the `SecureStorage` type from `./types.js` exactly (same `name`, `read`,
  `readAsync`, `update`, `delete` shape as `plainTextStorage`)

Use `execFileNoThrow` from `../../utils/execFileNoThrow.js` for all subprocess calls.
Use `jsonParse` and `jsonStringify` from `../../utils/slowOperations.js`.

#### 2b. Edit `src/utils/secureStorage/index.ts`

Current content (lines 9–17):
```typescript
export function getSecureStorage(): SecureStorage {
  if (process.platform === 'darwin') {
    return createFallbackStorage(macOsKeychainStorage, plainTextStorage)
  }

  // TODO: add libsecret support for Linux

  return plainTextStorage
}
```

Replace with:
```typescript
import { linuxSecretServiceStorage } from './linuxSecretServiceStorage.js'

export function getSecureStorage(): SecureStorage {
  if (process.platform === 'darwin') {
    return createFallbackStorage(macOsKeychainStorage, plainTextStorage)
  }

  if (process.platform === 'linux') {
    return createFallbackStorage(linuxSecretServiceStorage, plainTextStorage)
  }

  return plainTextStorage
}
```

Add the import at the top of the file alongside the existing imports.

---

### TASK 3 — Rate limiting for WebFetch, MCP tool calls, and API calls

**Why:** No per-minute or per-session rate limits exist on external tool calls. An LLM in a
loop could exhaust API quotas or cause resource abuse.

#### 3a. Create `src/utils/rateLimiter.ts`

New file. Implement a simple sliding-window rate limiter class:

```typescript
export class RateLimiter {
  private timestamps: number[] = []

  constructor(
    private readonly maxCalls: number,
    private readonly windowMs: number,
  ) {}

  /** Returns true if the call is allowed; false if the rate limit is exceeded. */
  check(): boolean {
    const now = Date.now()
    this.timestamps = this.timestamps.filter(t => now - t < this.windowMs)
    if (this.timestamps.length >= this.maxCalls) {
      return false
    }
    this.timestamps.push(now)
    return true
  }

  /** Returns milliseconds until the next allowed call, or 0 if allowed now. */
  msUntilNext(): number {
    if (this.timestamps.length < this.maxCalls) return 0
    const oldest = this.timestamps[0]!
    return this.windowMs - (Date.now() - oldest)
  }
}

// Shared singletons — one per resource type
export const webFetchRateLimiter = new RateLimiter(60, 60_000)   // 60 fetches/min
export const mcpToolRateLimiter  = new RateLimiter(120, 60_000)  // 120 tool calls/min
```

#### 3b. Edit `src/tools/WebFetchTool/utils.ts`

At the top of the `getURLMarkdownContent` function (after the `validateURL` check, around
line 353), add a rate limit guard:

```typescript
import { webFetchRateLimiter } from '../../utils/rateLimiter.js'

// Inside getURLMarkdownContent, after validateURL check:
if (!webFetchRateLimiter.check()) {
  const waitMs = webFetchRateLimiter.msUntilNext()
  throw new Error(
    `WebFetch rate limit exceeded. Too many requests in a short window. ` +
    `Try again in ${Math.ceil(waitMs / 1000)} seconds.`
  )
}
```

#### 3c. Edit `src/services/mcp/client.ts`

Find the function that invokes MCP tool calls (search for `callTool` or `request` calls that
go to the MCP SDK client). Before each tool invocation, add:

```typescript
import { mcpToolRateLimiter } from '../../utils/rateLimiter.js'

// Before each MCP tool call:
if (!mcpToolRateLimiter.check()) {
  throw new Error(
    `MCP tool rate limit exceeded. Maximum 120 tool calls per minute. ` +
    `Wait ${Math.ceil(mcpToolRateLimiter.msUntilNext() / 1000)}s before retrying.`
  )
}
```

---

### TASK 4 — Create `ENVIRONMENT_VARIABLES.md` at repo root

**Why:** 50+ env vars are used with no documentation. Users may misconfigure or accidentally
expose secrets.

Create `/home/user/claude-code/ENVIRONMENT_VARIABLES.md` with these documented variables
(fill in from `grep -rn "process.env\." src/ --include="*.ts" | grep -v "node_modules" | sort -u`):

Minimum required sections:

```markdown
# Environment Variables

## Required
- `ANTHROPIC_API_KEY` — Anthropic API key. Used when no OAuth session is active.

## Authentication
- `CLAUDE_CODE_USE_BEDROCK=1` — Use AWS Bedrock instead of direct Anthropic API.
- `CLAUDE_CODE_USE_VERTEX=1` — Use Google Vertex AI instead of direct Anthropic API.
- `AWS_REGION` — Required when USE_BEDROCK=1.
- `ANTHROPIC_AUTH_TOKEN` — Override bearer token for API calls.

## Timeouts & Limits
- `API_TIMEOUT_MS` — Override API request timeout (default: 600000ms / 10 minutes).
- `MCP_TIMEOUT` — Override MCP server connection timeout (default: 30000ms).

## Debug & Logging
- `CLAUDE_CODE_DEBUG_LOGS_DIR` — Directory to write debug logs to. WARNING: logs may
  contain file paths and URLs. Never enable in production without log access controls.

## Feature Flags
- `USER_TYPE=ant` — Enables Anthropic-internal analytics events. Do not set externally.

## Security
- `SKIP_WEB_FETCH_PREFLIGHT=1` (via settings.skipWebFetchPreflight) — Skips the
  Anthropic domain blocklist check. Only for air-gapped enterprise environments.
```

---

## P1 — HIGH PRIORITY

---

### TASK 5 — Add private IP blocklist to WebFetch (SSRF hardening)

**Why:** `validateURL` in `src/tools/WebFetchTool/utils.ts` (lines 139–169) only checks
that the hostname has at least two parts. Private IP ranges (10.x, 172.16.x, 192.168.x,
127.x) are not explicitly blocked.

**Edit `src/tools/WebFetchTool/utils.ts`:**

Add this function before `validateURL`:

```typescript
function isPrivateIpRange(hostname: string): boolean {
  // Block loopback
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
    return true
  }
  // Parse IPv4 dotted-decimal
  const octets = hostname.split('.').map(Number)
  if (octets.length === 4 && octets.every(o => !isNaN(o) && o >= 0 && o <= 255)) {
    const [a, b] = octets
    if (a === 10) return true                           // 10.0.0.0/8
    if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true  // 172.16.0.0/12
    if (a === 192 && b === 168) return true            // 192.168.0.0/16
    if (a === 127) return true                          // 127.0.0.0/8
    if (a === 169 && b === 254) return true            // 169.254.0.0/16 link-local
    if (a === 0) return true                            // 0.0.0.0/8
  }
  return false
}
```

In `validateURL`, after the `parts.length < 2` check (line 164), add:

```typescript
if (isPrivateIpRange(hostname)) {
  return false
}
```

Also reduce the domain check cache TTL on line 77 from `5 * 60 * 1000` to `60 * 1000`
(1 minute):

```typescript
const DOMAIN_CHECK_CACHE = new LRUCache<string, true>({
  max: 128,
  ttl: 60 * 1000, // 1 minute — reduce TOCTOU window for domain status changes
})
```

---

### TASK 6 — Read JWT from stdin instead of argv (shell history exposure)

**Why:** Line 162 in `src/commands/mcp/xaaIdpCommand.ts` has a TODO noting that `--id-token`
accepts the JWT as a CLI argument, which leaks it into shell history.

**Edit `src/commands/mcp/xaaIdpCommand.ts`:**

Replace the `--id-token <jwt>` option with a `--id-token-stdin` flag:

```typescript
// Replace lines ~165-168:
.option(
  '--id-token-stdin',
  'Read pre-obtained id_token from stdin (avoids shell history exposure)',
)
// Keep --id-token for backwards compatibility in conformance/e2e tests only,
// but document it as unsafe for interactive use
.option(
  '--id-token <jwt>',
  '[UNSAFE: prefer --id-token-stdin] Write id_token directly (for automated tests only)',
)
```

In the `.action` handler (around line 169), add stdin reading:

```typescript
let idToken = options.idToken
if (options.idTokenStdin) {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer)
  }
  idToken = Buffer.concat(chunks).toString('utf-8').trim()
}
if (idToken) {
  const expiresAt = saveIdpIdTokenFromJwt(idp.issuer, idToken)
  // ...rest of existing handler
}
```

---

### TASK 7 — Migrate legacy API key macOS path to use SecureStorage

**Why:** `src/utils/auth.ts` lines 1054 and 1106 have `// TODO: migrate to SecureStorage`
comments. These code paths directly call `execSyncWithDefaults_DEPRECATED` and use the raw
`security` CLI instead of going through the `SecureStorage` abstraction.

**Edit `src/utils/auth.ts`:**

**Line 1051–1087 (`getApiKeyFromConfigOrMacOSKeychain`):**

Replace the macOS-specific `security` CLI block with a call through `getSecureStorage()`:

```typescript
import { getSecureStorage } from './secureStorage/index.js'

export const getApiKeyFromConfigOrMacOSKeychain = memoize(
  (): { key: string; source: ApiKeySource } | null => {
    if (isBareMode()) return null

    // Read from platform-appropriate secure storage (keychain on macOS, secret-service
    // on Linux, plaintext fallback elsewhere)
    const storage = getSecureStorage()
    const stored = storage.read()
    if (stored?.primaryApiKey) {
      return { key: stored.primaryApiKey, source: '/login managed key' }
    }

    const config = getGlobalConfig()
    if (!config.primaryApiKey) {
      return null
    }
    return { key: config.primaryApiKey, source: '/login managed key' }
  },
)
```

**Lines 1094–end of `saveApiKey`:**

Replace with a call through `SecureStorage`:

```typescript
export async function saveApiKey(apiKey: string): Promise<void> {
  if (!isValidApiKey(apiKey)) {
    throw new Error(
      'Invalid API key format. API key must contain only alphanumeric characters, dashes, and underscores.',
    )
  }

  const storage = getSecureStorage()
  const existing = storage.read() ?? {}
  const result = storage.update({ ...existing, primaryApiKey: apiKey })
  if (!result.success) {
    throw new Error('Failed to save API key to secure storage.')
  }
  if (result.warning) {
    // Surface warning to user about plaintext storage
    console.warn(`[Security] ${result.warning}`)
  }
}
```

Remove the now-unused `maybeRemoveApiKeyFromMacOSKeychain` calls and direct `execa('security', ...)`
invocations in `saveApiKey` after this change.

---

### TASK 8 — Sanitize absolute file paths from user-facing error messages

**Why:** Error messages passed to the LLM or rendered in the UI sometimes include absolute
paths (e.g., `/home/user/project/.env.local`). These can leak user environment details.

**Create `src/utils/sanitizeErrorMessage.ts`:**

```typescript
import { homedir } from 'os'

const HOME = homedir()

/** Strip absolute paths from error messages before showing them to the user or LLM. */
export function sanitizeErrorMessage(message: string): string {
  // Replace /home/username/... with ~/...
  return message.replace(new RegExp(HOME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '~')
}
```

**Usage:** Import and apply `sanitizeErrorMessage` in:
- `src/services/api/errors.ts` — wrap error `.message` values before returning user-facing strings
- Any `PermissionResult` constructors that include file paths in `reason` strings
- Any `throw new Error(...)` that interpolates a file path in tool error returns

Search for the pattern: `grep -rn "path\|filePath\|file_path" src/tools --include="*.ts" | grep "throw\|Error("` to find all injection points.

---

### TASK 9 — Add CSRF token validation to bridge endpoints

**Why:** `src/bridge/bridgeMain.ts` has JWT validation via `src/bridge/jwtUtils.ts` but no
CSRF protection on stateful POST endpoints. A malicious webpage could trigger bridge actions
if a victim visits it while Claude Code's bridge is running.

**Edit `src/bridge/bridgeMain.ts`:**

At bridge server startup, generate a CSRF secret and store it in memory:

```typescript
import { randomBytes } from 'crypto'

const CSRF_SECRET = randomBytes(32).toString('hex')

function validateCsrfToken(req: IncomingMessage): boolean {
  const token = req.headers['x-csrf-token']
  return token === CSRF_SECRET
}
```

In the bridge's HTTP request handler, for all non-GET methods, call `validateCsrfToken(req)`
before processing. Return HTTP 403 if it fails.

Expose the CSRF secret to clients at startup by including it in the initial handshake response
or in the bridge config that IDE extensions read. Grep for where the bridge port/JWT is
communicated to the IDE to find the right place to add `csrfToken: CSRF_SECRET`.

---

### TASK 10 — Add MCP connection handshake timeout (defense in depth)

**Why:** `src/services/mcp/client.ts` line 456–458 shows `getConnectionTimeoutMs()` returns
30s (or `MCP_TIMEOUT` override). Verify this timeout is actually applied to the `client.connect(transport)`
call in `connectToServer` (line 595).

**Edit `src/services/mcp/client.ts`:**

Inside `connectToServer` (after the transport is created, before `client.connect(transport)`),
wrap the connect call with a race:

```typescript
const connectTimeoutMs = getConnectionTimeoutMs()
const connectPromise = client.connect(transport)
const timeoutPromise = new Promise<never>((_, reject) =>
  setTimeout(
    () => reject(new Error(`MCP server "${name}" connection timed out after ${connectTimeoutMs}ms`)),
    connectTimeoutMs,
  ),
)
await Promise.race([connectPromise, timeoutPromise])
```

If the connect call is already wrapped in a timeout elsewhere, verify it covers the full
handshake (including capability negotiation), not just the TCP connect.

---

## P2 — MEDIUM PRIORITY

---

### TASK 11 — Add request correlation ID to tool call chains

**Why:** There is no way to trace a single user turn across WebFetch, MCP, and API calls in
logs. This makes debugging production issues very difficult.

**Create `src/utils/correlationId.ts`:**

```typescript
import { randomBytes } from 'crypto'
import { AsyncLocalStorage } from 'async_hooks'

const storage = new AsyncLocalStorage<{ correlationId: string }>()

export function runWithCorrelationId<T>(fn: () => T): T {
  return storage.run({ correlationId: randomBytes(8).toString('hex') }, fn)
}

export function getCorrelationId(): string {
  return storage.getStore()?.correlationId ?? 'no-correlation-id'
}
```

**Usage:**
- At the start of each user turn (where the main assistant loop begins), wrap execution
  in `runWithCorrelationId(() => ...)`.
- In `src/utils/debug.ts`, include `getCorrelationId()` in every `logForDebugging` call.
- In `src/services/api/client.ts` (around line 119), include the correlation ID in the
  debug log for API requests.
- In `src/tools/WebFetchTool/utils.ts` and `src/services/mcp/client.ts`, include the
  correlation ID in any debug/error logs emitted during tool execution.

---

### TASK 12 — Heartbeat logging for operations exceeding 5 seconds

**Why:** WebFetch and MCP tool calls can run for up to 60 seconds with no log output,
making it impossible to tell if a hang is in progress.

**Edit `src/tools/WebFetchTool/utils.ts`:**

In `getURLMarkdownContent`, after calling `getWithPermittedRedirects`, add a heartbeat
timer:

```typescript
import { logForDebugging } from '../../utils/debug.js'

const heartbeatId = setInterval(() => {
  logForDebugging(`[WebFetch] still waiting for ${upgradedUrl}...`, { level: 'info' })
}, 5000)

try {
  const response = await getWithPermittedRedirects(upgradedUrl, abortController.signal, isPermittedRedirect)
  // ... existing code
} finally {
  clearInterval(heartbeatId)
}
```

Apply the same pattern in `src/services/mcp/client.ts` around MCP tool call invocations.

---

### TASK 13 — Automatic migration from plaintext MCP secrets in settings.json

**Why:** Audit finding: old versions of Claude Code stored MCP OAuth secrets in plaintext
`settings.json` (confirmed by comments at `src/utils/plugins/mcpbHandler.ts:181–213`). Users
who upgraded may still have plaintext secrets. The code at line 213 notes `"remove stale
plaintext from settings.json"` but there is no automatic migration on upgrade.

**Edit `src/utils/plugins/mcpbHandler.ts`:**

Find the section around line 213 that removes stale plaintext. Add a startup-time migration
function that:

1. Reads `settings.json` and scans all MCP server configs for fields matching the pattern
   `client_secret`, `clientSecret`, `access_token`, `refresh_token`, `token`.
2. For any plaintext secret found, moves it to `SecureStorage` under a namespaced key
   (e.g., `mcp:${serverName}:${fieldName}`).
3. Overwrites the `settings.json` entry with a placeholder (e.g., `"<migrated-to-secure-storage>"`).
4. Logs a warning to the user: `"Migrated plaintext MCP secrets to secure storage for server: <name>"`.

Call this migration function once at startup from `src/setup.ts` or wherever other migrations
run.

---

### TASK 14 — Switch Bash heredoc validation to use tree-sitter as primary

**Why:** `src/tools/BashTool/bashSecurity.ts` uses regex-based heredoc parsing as the
primary path and tree-sitter as a fallback. Regex-based heredoc detection has known edge
cases (commands outside heredoc bodies being missed). Tree-sitter is already imported.

**Edit `src/tools/BashTool/bashSecurity.ts`:**

Locate the heredoc validation logic (around lines 288–583). Find where `treeSitter` analysis
is checked — it is accessed via the `ValidationContext.treeSitter` field. Identify the
`isSafeHeredoc()` function or equivalent.

Change the priority so that when `treeSitter` analysis is available (non-null), it is used
**instead of** the regex path, rather than as a fallback. The structure should be:

```typescript
function validateHeredocSafety(ctx: ValidationContext): PermissionResult | null {
  if (ctx.treeSitter) {
    // Primary: use accurate AST-based heredoc analysis
    return validateHeredocWithTreeSitter(ctx.treeSitter, ctx.originalCommand)
  }
  // Fallback: regex-based (kept for cases where tree-sitter parse fails)
  return validateHeredocWithRegex(ctx)
}
```

Ensure the tree-sitter path validates that no command substitution (`$(...)`, backticks)
appears **outside** heredoc body nodes in the AST.

---

### TASK 15 — Document all security-relevant TODOs

**Why:** Security-related TODOs are scattered across the codebase with no priority tracking.

Run this command to find all of them:
```bash
grep -rn "TODO\|FIXME" src/ --include="*.ts" | \
  grep -i "security\|secret\|credential\|auth\|token\|jwt\|keychain\|libsecret\|stdin\|password" | \
  sort
```

For each result:
- If the TODO is addressed by Tasks 1–14 above: remove the comment after implementing the task.
- If the TODO is NOT addressed above and is security-relevant: convert it to a GitHub issue
  reference comment: `// TODO(issue #XXX): <description>` so it is tracked.

Specific high-priority TODOs to address or track:
- `src/utils/secureStorage/index.ts:14` — Addressed by Task 2
- `src/utils/auth.ts:1054` — Addressed by Task 7
- `src/utils/auth.ts:1106` — Addressed by Task 7
- `src/commands/mcp/xaaIdpCommand.ts:162` — Addressed by Task 6
- `src/services/mcp/auth.ts:1743` — Add cross-process lockfile before GA (track as issue)
- `src/services/mcp/client.ts:681` — Use auth token from lockfile (track as issue)

---

## Verification Checklist

After completing all tasks, verify:

- [ ] `git status` shows `.gitignore` is committed and `.credentials.json` is not tracked
- [ ] `ENVIRONMENT_VARIABLES.md` exists and documents all vars from `grep -rn "process.env\." src/`
- [ ] `PRODUCTION_READINESS.md` TODOs for Tasks 1–14 are all implemented
- [ ] On Linux: `secret-tool` is called for credential storage; falls back gracefully to plaintext if not installed
- [ ] On macOS: existing keychain behavior is unchanged
- [ ] WebFetch: private IPs (10.x, 127.x, 192.168.x) are blocked with a clear error
- [ ] WebFetch: 61st request within a minute returns a rate limit error
- [ ] `--id-token <jwt>` in `mcp xaa login` warns about shell history; `--id-token-stdin` works
- [ ] Bridge POST endpoints return 403 without the correct `x-csrf-token` header
- [ ] MCP connect calls time out after 30s with a readable error message
- [ ] Debug logs include `correlationId` when enabled
- [ ] No plaintext secrets remain in `settings.json` after migration runs (test with a fresh settings file containing a dummy `client_secret`)
- [ ] All security-related TODO comments are either removed (task done) or linked to a tracking issue

---

## Notes for the Implementing Agent

1. **Do not** change any macOS keychain behavior — it is correct and battle-tested.
2. **Do not** remove the plaintext fallback in `createFallbackStorage` — it is the safety
   net when libsecret is not installed on Linux.
3. **Do not** introduce `child_process.exec()` or `execSync()` with string interpolation —
   always use `execFileNoThrow` or `execa` with argument arrays.
4. The `SecureStorage` interface (in `src/utils/secureStorage/types.ts`) must be satisfied
   exactly — use `satisfies SecureStorage` on any new implementation object.
5. Rate limiter instances in `src/utils/rateLimiter.ts` are module-level singletons — they
   reset only on process restart, which is the desired behavior.
6. For Task 4 (CSRF), the bridge is local-only, so the CSRF token does not need to be
   cryptographically tied to a session — a random 256-bit value per process start is sufficient.
