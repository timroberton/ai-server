# AI Server

Centralized Anthropic Claude API proxy server. Completely agnostic - clients pass system prompts, tools, and all configuration.

## Architecture

- **Platform**: Fly.io
- **Runtime**: Deno + TypeScript
- **Purpose**: Handle long-running AI requests without timeout (>30s)
- **Endpoint**: Single `/api/chat` endpoint that proxies to Anthropic

## Local Development

```bash
# Install Deno (if not already installed)
curl -fsSL https://deno.land/x/install/install.sh | sh

# Create .env.local
cp .env.example .env.local
# Add your ANTHROPIC_API_KEY

# Run server
deno task dev

# Test
curl http://localhost:8000/health
```

## Deployment

### Initial Setup

```bash
# Install Fly CLI
curl -L https://fly.io/install.sh | sh

# Login to Fly.io
fly auth login

# Create app (first time only)
fly launch --no-deploy

# Set secrets
fly secrets set ANTHROPIC_API_KEY=sk-ant-your-key-here

# Deploy
fly deploy
```

### Subsequent Deployments

```bash
fly deploy
```

### Monitoring

```bash
# View logs
fly logs

# Check status
fly status

# SSH into machine
fly ssh console

# View dashboard
fly dashboard
```

## API Usage

### Endpoint

```
POST https://ai-server.fly.dev/api/chat
```

### Request Format

Clients pass **everything** in the request body - system prompts, tools, model config, etc.

```typescript
{
  "messages": [
    { "role": "user", "content": "Hello" }
  ],
  "model": "claude-sonnet-4-5-20250929",
  "max_tokens": 4096,
  "stream": true,
  "system": "You are a helpful assistant...",  // optional
  "tools": [...],                               // optional
  "temperature": 0.5                            // optional
}
```

### Response

- Non-streaming: Returns Anthropic API response as-is
- Streaming: Server-Sent Events (SSE) format

### Example Client Code

```typescript
const response = await fetch("https://ai-server.fly.dev/api/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    messages: [{ role: "user", content: "Hello" }],
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 4096,
    stream: true,
    system: "You are an expert assistant.",
    tools: [
      {
        name: "my_tool",
        description: "Does something",
        input_schema: { type: "object", properties: {} }
      }
    ]
  })
});

// Handle streaming response
const reader = response.body.getReader();
// ... process SSE stream
```

## Configuration

All configuration is passed by clients. Server has:

- No app-specific configs
- No hardcoded system prompts
- No hardcoded tools
- Single agnostic endpoint

## Files

```
ai-server/
├── src/
│   ├── main.ts              # HTTP server
│   ├── anthropic_proxy.ts   # Proxy logic
│   └── streaming.ts         # SSE handler
├── panther/                 # Shared library (types, utils)
├── Dockerfile
├── fly.toml
├── deno.json
└── README.md
```

## Scaling

```bash
# Scale to zero when idle (cheaper)
fly scale count 0 --max-machines 1

# Always have 1 machine running
fly scale count 1
```

## Cost Estimation

- Compute: ~$1-5/month (scale to zero when idle)
- Fly.io hobby tier is very cost-effective
- Actual AI costs via Anthropic API unchanged
