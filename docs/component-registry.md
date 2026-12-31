# Component registry

| Component | Type | Status | Purpose doc |
|-----------|------|--------|-------------|
| `board-model` | component-pack | active, defines notes, elements, and presence, and reads only listed colours. It edits notes, and merges, repairs, and bounds editor and peer values | [purpose](../src/board-model/docs/purpose.md) |
| `sync-server` | microservice | active, owns board, member, and token tables, admits only members, retries failed stores, unloads idle boards, and caps board weight cheaply. It checks input and names auth outages. It caps each agent token and owner, ends revoked access everywhere, stamps presence, and holds 100 people on a board. It gives members voice tickets, and a removal ends their voice. It resets long board history, keeps 9 old states, and renews or closes sockets at token expiry | [purpose](../src/sync-server/docs/purpose.md) |
| `agent-mcp` | microservice | active, gives MCP clients tools for every object, comments, and diagrams over stdio. It checks its base URL, bounds each answer | [purpose](../src/agent-mcp/docs/purpose.md) |
| `canvas-web` | microfrontend | active, owns the offline copy per account, signs people in, and manages members and agent tokens. It draws cursors over overlays, zooms on any wheel, clips and sharpens note text, and draws, arranges, and undoes notes, shapes, and text. It runs board voice through `proximity-client`, and lists who is in voice. It sends a CSP that allows sign-in renewal, and runs unprivileged. Voice and sign-in run in three engines, and 8 real pages share one voice space. It reconnects at token expiry, and registration keeps the invite | [purpose](../src/canvas-web/docs/purpose.md) |

Each of the four components passes the root lint check, `pnpm run lint` (ADR-0013).
