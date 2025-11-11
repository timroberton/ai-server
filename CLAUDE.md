# AI Server Project

See PLAN.md for comprehensive architecture, rationale, and implementation details.

## Quick Context

This is a centralized Anthropic Claude API proxy server for all apps:
- **Platform**: Fly.io (same as uncertainty-server)
- **Runtime**: Deno + TypeScript
- **Purpose**: Handle long-running AI requests without timeout (>30s)
- **Apps**: who-abortion-care, marker, future apps

## Key Files

- `PLAN.md` - Full technical plan and architecture
- `src/` - Server implementation (to be created)
- `Dockerfile` - Container definition (to be created)
- `fly.toml` - Fly.io config (to be created)

## Implementation Status

Currently in planning phase. Start with Phase 1 in PLAN.md.
