# AI Server - Comprehensive Plan & Rationale

## Executive Summary

Create a centralized AI proxy server to handle Anthropic Claude API requests for all applications (who-abortion-care, marker, future apps). Deployed on Fly.io alongside the existing uncertainty-server, using Deno as the runtime.

## Problem Statement

### Current Situation

The who-abortion-care app uses Netlify Functions to proxy Anthropic API requests. This approach has critical limitations:

1. **Timeout Issues**: Netlify Functions timeout after 10s (free tier) or 26s (pro tier)
2. **No Control Over Response Time**: Anthropic API can take >30 seconds, especially with complex tool use
3. **Not Scalable**: Each app would need its own Netlify function implementation
4. **Duplication**: Same proxy logic would be copied across multiple projects

### Specific Failure Case

```
Error: API request failed: 500 Internal Server Error -
TimeoutError: Task timed out after 30.00 seconds
```

This occurs when Anthropic's response (including tool execution cycles) exceeds Netlify's hard timeout limit.

### Attempted Solutions (Not Viable)

- **Netlify Background Functions**: Don't support streaming responses
- **Increase Netlify Timeout**: Maximum 26s on Pro plan, still insufficient
- **Deno Deploy**: Doesn't support Docker containers (needed for R uncertainty-server)

## Solution: Centralized AI Server

### Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                         Fly.io Account                       │
│                                                              │
│  ┌────────────────────┐         ┌────────────────────┐     │
│  │ uncertainty-server │         │    ai-server       │     │
│  │  (R + Plumber)     │         │  (Deno + TypeScript)│     │
│  │  Port: 8000        │         │  Port: 8000        │     │
│  └────────────────────┘         └────────────────────┘     │
│         Existing                        New                 │
└─────────────────────────────────────────────────────────────┘
                                          │
                    ┌─────────────────────┼─────────────────────┐
                    │                     │                     │
         ┌──────────▼─────────┐  ┌───────▼──────┐  ┌──────────▼─────────┐
         │ who-abortion-care  │  │    marker    │  │   future apps      │
         │  (Netlify/Static)  │  │  (Netlify)   │  │                    │
         └────────────────────┘  └──────────────┘  └────────────────────┘
```

### Why This Solves the Problem

1. **No Timeout Limits**: Fly.io has 60s idle timeout that resets when data flows through stream
2. **Streaming Compatible**: Server-Sent Events (SSE) continuously sends data, preventing timeout
3. **Single Source of Truth**: One server, all apps use it
4. **Platform Consolidation**: Same platform (Fly.io) hosts both R and AI servers
5. **Cost Effective**: Share infrastructure, single account

## Platform Selection

### Requirements

1. Must support Docker containers (for existing R uncertainty-server)
2. Must support Deno/Node.js (for new AI server)
3. Must support long-running streaming connections (>30s)
4. Must allow multiple apps in same account
5. Cost-effective for low-volume usage

### Platform Comparison

| Platform | Docker R | Deno/Node | Streaming | Multi-App | Verdict |
|----------|----------|-----------|-----------|-----------|---------|
| **Deno Deploy** | ❌ No | ✅ Native | ✅ Yes | ✅ Yes | ❌ Can't host R server |
| **Netlify** | ❌ No | ✅ Functions | ⚠️ 26s max | ✅ Yes | ❌ Timeout too short |
| **Railway** | ✅ Yes | ✅ Yes | ✅ Unlimited | ✅ Yes | ✅ Viable ($5/month) |
| **Render** | ✅ Yes | ✅ Yes | ✅ Unlimited | ✅ Yes | ✅ Viable (free tier) |
| **Fly.io** | ✅ Yes | ✅ Yes | ✅ 60s idle | ✅ Yes | ✅ **RECOMMENDED** |

### Why Fly.io?

1. **Proven R Support**: Explicit documentation for R Plumber APIs with Docker
2. **Best Value**: Most cost-effective hobby tier
3. **Global Edge Network**: Low latency worldwide
4. **Multiple Apps**: Can run both uncertainty-server and ai-server in same account
5. **Streaming Works**: 60s idle timeout resets with each data chunk (SSE handles this automatically)
6. **Developer Experience**: CLI-first workflow, similar to Railway/Heroku
7. **Existing Success**: uncertainty-server already containerized, proven pattern

### Fly.io Streaming Details

From research:
- 60-second idle timeout
- Timeout resets when ANY data is sent/received
- Server-Sent Events (SSE) automatically sends data chunks
- Anthropic streaming API sends chunks continuously → timeout never triggered
- If timeout occurs, can send periodic "keepalive" pings through stream

## Technical Architecture

### Repository Structure

```
ai-server/
├── src/
│   ├── main.ts                    # HTTP server entry point
│   ├── routes.ts                  # Route definitions
│   ├── anthropic_proxy.ts         # Core proxy logic
│   ├── streaming.ts               # SSE streaming handler
│   ├── configs/
│   │   ├── who_abortion.ts        # System prompt + tools
│   │   ├── marker.ts              # System prompt + tools
│   │   └── generic.ts             # Default fallback config
│   └── types.ts                   # Shared TypeScript types
├── Dockerfile                     # Container definition
├── fly.toml                       # Fly.io configuration
├── deno.json                      # Deno config
├── .env.example                   # Environment variables template
├── .gitignore
└── README.md                      # Deployment & usage docs
```

### API Endpoints

#### 1. App-Specific Endpoints

**POST /api/who-abortion**
- Merges who-abortion config (system prompt + tools) with client request
- Proxies to Anthropic API
- Returns streaming or non-streaming response

**POST /api/marker**
- Merges marker config with client request
- Same proxy logic, different config

**POST /api/ai** (Generic)
- Uses generic/default config
- For apps that don't need custom prompts/tools

#### 2. Health Check

**GET /health**
- Returns `{ status: "ok", timestamp: "..." }`
- Used by Fly.io health checks

### Request/Response Flow

```
Client App (who-abortion-care)
  │
  │ POST /api/who-abortion
  │ Body: { messages: [...], stream: true, max_tokens: 4096 }
  │ Headers: { "Content-Type": "application/json" }
  │
  ▼
AI Server (Deno on Fly.io)
  │
  ├─ Extract endpoint (/api/who-abortion)
  ├─ Load config (configs/who_abortion.ts)
  ├─ Validate request body
  ├─ Remove conversationId (not valid for Anthropic)
  ├─ Merge: { system: config.systemPrompt, tools: config.tools, ...clientBody }
  │
  ▼
Anthropic API (https://api.anthropic.com/v1/messages)
  │
  │ Streaming Response (Server-Sent Events)
  │
  ▼
AI Server
  │
  ├─ Stream chunks back to client
  ├─ Each chunk resets 60s timeout
  │
  ▼
Client App
  │
  └─ _305_ai module processes stream
     (No changes needed to client code!)
```

### Configuration Architecture

Each app has a config file that exports:

```typescript
// configs/who_abortion.ts
export const config = {
  systemPrompt: `You are an expert in abortion care...`,
  tools: [
    {
      name: "create_report",
      description: "Creates a report...",
      input_schema: { ... }
    }
  ],
  model: "claude-sonnet-4-5-20250929", // optional override
  max_tokens: 8192 // optional override
};
```

**Key Insight**: Tools are defined server-side as schemas only. Client still handles tool execution and sends results back.

### Streaming Implementation

```typescript
// Server-Sent Events format
async function streamAnthropicResponse(anthropicResponse: Response, clientResponse: Response) {
  const reader = anthropicResponse.body.getReader();
  const encoder = new TextEncoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    // Forward chunk to client
    await clientResponse.body.write(encoder.encode(value));
    // This write() resets the 60s timeout
  }
}
```

## Implementation Plan

### Phase 1: Core Server Setup

1. Initialize Deno project with `deno.json`
2. Create HTTP server with route handling
3. Implement health check endpoint
4. Add environment variable loading (`ANTHROPIC_API_KEY`)

### Phase 2: Proxy Logic

1. Create Anthropic proxy function
2. Implement request validation
3. Add `conversationId` extraction (same as Netlify function)
4. Implement non-streaming proxy first (simpler)
5. Add error handling and logging

### Phase 3: Streaming Support

1. Implement Server-Sent Events (SSE) handler
2. Add stream-specific error handling
3. Test with long-running requests (>30s)
4. Verify timeout behavior

### Phase 4: App-Specific Configs

1. Create config system (who-abortion, marker, generic)
2. Implement config loading based on endpoint
3. Add config merging logic
4. Test with who-abortion-care client

### Phase 5: Containerization & Deployment

1. Write Dockerfile (Deno base image)
2. Create `fly.toml` configuration
3. Deploy to Fly.io
4. Test health checks
5. Verify streaming works in production

### Phase 6: Client Migration

1. Update who-abortion-care fetch URL
2. Remove Netlify function
3. Test all scenarios (streaming, tools, errors)
4. Update marker when ready
5. Document usage for future apps

## Deployment Strategy

### Fly.io Setup

```toml
# fly.toml
app = "ai-server"
primary_region = "sea"  # Seattle, or nearest region

[build]
  dockerfile = "Dockerfile"

[env]
  PORT = "8000"

[http_service]
  internal_port = 8000
  force_https = true
  auto_stop_machines = "stop"
  auto_start_machines = true
  min_machines_running = 0  # Scale to zero when idle

[[http_service.checks]]
  interval = "30s"
  timeout = "5s"
  grace_period = "10s"
  method = "GET"
  path = "/health"
```

### Environment Variables

Required in Fly.io secrets:
- `ANTHROPIC_API_KEY`: Your Anthropic API key

Set with: `fly secrets set ANTHROPIC_API_KEY=sk-ant-...`

### Deployment Commands

```bash
# Initial deployment
fly launch --no-deploy  # Create app, don't deploy yet
fly secrets set ANTHROPIC_API_KEY=sk-ant-...
fly deploy

# Subsequent deployments
fly deploy

# View logs
fly logs

# SSH into machine
fly ssh console
```

### Scaling

```bash
# Scale to always have 1 machine running
fly scale count 1

# Scale to zero when idle (cheaper)
fly scale count 0 --max-machines 1
```

## Migration from Netlify Functions

### What Changes

**In who-abortion-care:**

```typescript
// OLD: netlify/functions/ai.ts
const response = await fetch('/netlify/functions/ai', { ... });

// NEW: direct to ai-server
const response = await fetch('https://ai-server.fly.dev/api/who-abortion', { ... });
```

**Environment Variable:**

```bash
# Add to .env
VITE_AI_SERVER_URL=https://ai-server.fly.dev
```

```typescript
// Use in code
const AI_URL = import.meta.env.VITE_AI_SERVER_URL;
const response = await fetch(`${AI_URL}/api/who-abortion`, { ... });
```

### What Stays the Same

- All client-side code (_305_ai module)
- Request/response format
- Streaming handling
- Tool execution
- Error handling

### Deletion Checklist

- [ ] Remove `netlify/functions/ai.ts`
- [ ] Remove `@netlify/functions` from devDependencies
- [ ] Remove `netlify-cli` from devDependencies (if not needed for hosting)
- [ ] Change dev script back to `vite` (from `netlify dev`)
- [ ] Update `ANTHROPIC_API_KEY` location (Netlify → local .env only)

## Security Considerations

### API Key Protection

- API key stored in Fly.io secrets (encrypted at rest)
- Never exposed to client
- Server validates requests before proxying

### Request Validation

```typescript
// Validate required fields
if (!body.messages || !Array.isArray(body.messages)) {
  return new Response("Invalid request", { status: 400 });
}

// Sanitize inputs
const sanitizedMessages = body.messages.map(msg => ({
  role: msg.role,
  content: msg.content
  // Strip any suspicious fields
}));
```

### Rate Limiting (Future)

Consider adding:
- Per-app rate limits
- Per-IP rate limits
- Cost tracking/alerts

### CORS

```typescript
headers: {
  "Access-Control-Allow-Origin": "*", // Or specific domains
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
}
```

Initially allow all origins, restrict later if needed.

## Cost Estimation

### Fly.io Pricing (Hobby Tier)

Rough estimates based on low usage:

- **Compute**: ~$1-5/month (scale to zero when idle)
- **Egress**: Minimal (Anthropic responses compressed)
- **Total**: $5-10/month combined with uncertainty-server

Compare to:
- Netlify Pro (for 26s timeout): $19/month
- Railway: $5/month minimum credit

### Anthropic API Costs

Actual AI costs unchanged (same API calls, just different proxy)

## Testing Strategy

### Local Development

```bash
# Run locally
deno run --allow-net --allow-env --allow-read src/main.ts

# Test health check
curl http://localhost:8000/health

# Test proxy (non-streaming)
curl -X POST http://localhost:8000/api/who-abortion \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Hello"}],"stream":false}'

# Test proxy (streaming)
curl -X POST http://localhost:8000/api/who-abortion \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Hello"}],"stream":true}'
```

### Production Testing

1. Deploy to Fly.io
2. Test health check: `curl https://ai-server.fly.dev/health`
3. Test from who-abortion-care staging/local
4. Verify streaming works for >30s responses
5. Test error cases (invalid API key, malformed requests)
6. Monitor logs during initial usage

### Load Testing (Future)

```bash
# Use tool like `wrk` or `hey` to simulate concurrent requests
hey -n 100 -c 10 https://ai-server.fly.dev/api/who-abortion
```

## Monitoring & Observability

### Fly.io Built-in

- `fly logs`: Real-time log streaming
- `fly status`: Machine status
- `fly dashboard`: Web UI metrics

### Logging Strategy

Log all requests:
```typescript
console.log({
  timestamp: new Date().toISOString(),
  endpoint: req.url,
  method: req.method,
  status: response.status,
  duration_ms: duration
});
```

### Error Tracking (Future)

Consider adding:
- Sentry for error tracking
- Custom metrics (request count, latency, error rate)
- Anthropic API usage tracking

## Future Enhancements

### 1. Tool Execution Server-Side (Optional)

Currently tools are defined server-side but executed client-side. Could move execution server-side for:
- Better security
- Reduced client complexity
- Centralized tool logic

Trade-off: Tools need access to client state (e.g., `getResults()` in who-abortion-care)

### 2. Prompt Caching

Anthropic supports prompt caching to reduce Time To First Token by ~90%:

```typescript
system: [
  {
    type: "text",
    text: "Long system prompt...",
    cache_control: { type: "ephemeral" }
  }
]
```

Add to configs for faster responses.

### 3. Response Caching

Cache identical requests:
- Use Redis or Fly.io volumes
- Hash request body as cache key
- Return cached response if exists

### 4. Multi-Region Deployment

Deploy to multiple Fly.io regions:
- Reduce latency for global users
- Automatic failover

### 5. Monitoring Dashboard

Build simple dashboard to track:
- Request volume by app
- Average response time
- Error rate
- Cost per app

## Risks & Mitigations

### Risk 1: Fly.io Timeout Still Occurs

**Likelihood**: Low (SSE data flow should prevent)
**Impact**: High (same problem as Netlify)
**Mitigation**: Add keepalive pings every 30s if needed

```typescript
// If no data for 30s, send comment (SSE keepalive)
const keepalive = setInterval(() => {
  stream.write(": keepalive\n\n");
}, 30000);
```

### Risk 2: Fly.io Costs Higher Than Expected

**Likelihood**: Low (scale to zero when idle)
**Impact**: Medium (budget concern)
**Mitigation**:
- Monitor usage via Fly.io dashboard
- Set up billing alerts
- Scale to zero when idle

### Risk 3: Breaking Change in Anthropic API

**Likelihood**: Medium (APIs evolve)
**Impact**: High (all apps affected)
**Mitigation**:
- Pin Anthropic API version
- Monitor Anthropic changelog
- Test updates in staging before production

### Risk 4: Single Point of Failure

**Likelihood**: Medium (server outage)
**Impact**: High (all AI features down)
**Mitigation**:
- Fly.io has high uptime (>99.9%)
- Add health check monitoring with alerts
- Consider fallback to direct Anthropic calls (client-side)

## Success Criteria

### Must Have (MVP)

- [ ] Server deployed to Fly.io
- [ ] Health check returns 200
- [ ] who-abortion-care successfully calls `/api/who-abortion`
- [ ] Streaming works without timeout
- [ ] Tool use works (create_report)
- [ ] Errors are properly handled and logged

### Should Have (Post-MVP)

- [ ] marker app migrated to `/api/marker`
- [ ] Generic `/api/ai` endpoint working
- [ ] Documentation for adding new apps
- [ ] Monitoring/logging in place

### Nice to Have (Future)

- [ ] Prompt caching enabled
- [ ] Response caching for identical requests
- [ ] Rate limiting per app
- [ ] Multi-region deployment
- [ ] Cost tracking dashboard

## Timeline Estimate

- **Phase 1-2** (Core + Proxy): 2-3 hours
- **Phase 3** (Streaming): 1-2 hours
- **Phase 4** (Configs): 1 hour
- **Phase 5** (Deploy): 1-2 hours
- **Phase 6** (Migration): 1 hour
- **Testing & Refinement**: 2-3 hours

**Total**: 8-13 hours for complete implementation and migration

## References

### Platform Documentation

- Fly.io Docs: https://fly.io/docs/
- Fly.io R Plumber Guide: https://medium.com/tmobile-tech/using-docker-to-deploy-an-r-plumber-api-863ccf91516d
- Deno Deploy (for comparison): https://deno.com/deploy/docs

### Anthropic API

- Messages API: https://docs.anthropic.com/en/api/messages
- Streaming: https://docs.anthropic.com/en/api/messages-streaming
- Prompt Caching: https://docs.anthropic.com/en/docs/prompt-caching

### Related Projects

- uncertainty-server: `/Users/timroberton/projects/uncertainty-server`
- who-abortion-care: `/Users/timroberton/projects/who-abortion-care`
- Panther _305_ai module: `/Users/timroberton/projects/_TIM_LIBS/timroberton-panther/modules/_305_ai`

## Conclusion

This centralized AI server architecture solves the immediate timeout problem while providing a scalable, cost-effective foundation for all current and future apps that use Claude. By consolidating on Fly.io with the existing uncertainty-server, we maintain platform simplicity while gaining the flexibility to handle long-running AI interactions without timeout constraints.

The Deno-based implementation aligns with your technology preferences (TypeScript-first, modern runtime) while Docker containerization ensures deployment consistency and portability. The app-specific config system provides flexibility without duplicating core proxy logic across projects.

Next step: Begin implementation starting with Phase 1.
