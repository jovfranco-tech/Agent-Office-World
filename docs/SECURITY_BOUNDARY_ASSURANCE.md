# Security Boundary Assurance — Agent Office World (`REQ-0004`)

**Product classification:** Pure client-side interactive simulation & demonstrator (`React 18 + Vite 5 + TypeScript + Tailwind v4`).  
**Authentication / Backend API / Database scope:** Strictly non-applicable (`0` backend endpoints, `0` database connections, `0` user accounts, `0` session tokens, `0` PII storage, `0` runtime external LLM/network API calls).

## Verified Security Invariants

1. **Zero Server & Zero Persistence Attack Surface:** All simulation snapshots (`src/lib/simulation.ts`), agent motion (`src/lib/agentMovement.ts`), and chat template responses (`src/data/agentPersonalities.ts`) execute deterministically or locally in browser memory.
2. **Zero Runtime Network Egress / Secret Exposure:** All 30 Codex Pet spritesheets and manifests are pre-bundled in `public/sprites/codex-pets/`. Runtime UI source files (`src/`) contain zero `fetch`/`XMLHttpRequest`/`WebSocket` calls, zero `VITE_*` API secrets, zero `eval`/`new Function`, and zero `dangerouslySetInnerHTML`.
3. **Static HTTP Hardening (`vercel.json`):** Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cross-Origin-Opener-Policy: same-origin`.
4. **Clean Dependency Graph:** `npm audit --omit=dev` verified at `0` vulnerabilities across runtime dependencies (`react`, `react-dom`).
5. **Automated Enforcement:** Enforced by `tests/assets-and-security-boundary.test.mjs` on every test run.
