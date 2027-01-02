# Live Board

Live Board is an infinite board in the browser. Several people add and move notes on it at the same time. They can talk on it, and each voice comes from the place of the speaker's cursor.

## Parts

| Folder | What it does |
|--------|--------------|
| `src/canvas-web` | The web page |
| `src/sync-server` | Syncs and stores the boards, and checks who may open them |
| `src/board-model` | The data of a board |
| `src/agent-mcp` | Lets AI agents read and change a board, comment on it, and draw diagrams |

Voice comes from the [proximity service](https://github.com/martinmayer-tech/proximity-voice-service), which has its own repository. This one pins a commit of it (ADR-0110).

## Run it on your computer

You need Docker Compose.

1. Set three secrets of your own. Compose has no default for them.

   ```sh
   export KEYCLOAK_ADMIN_PASSWORD=$(openssl rand -hex 24)
   export LIVE_BOARD_BACKEND_SECRET=$(openssl rand -hex 24)
   export LIVEKIT_API_SECRET=$(openssl rand -hex 24)
   ```

2. Start the stack.

   ```sh
   docker compose up --build --detach --wait
   ```

3. Open `http://localhost:5173`, and register an account. The confirmation mail arrives at `http://localhost:8025`.

For agent tokens and links for guests, also export an `AGENT_TOKEN_SECRET` of at least 32 characters.

## Run it on a server

See [Run Live Board on a server](deploy/production/README.md). It adds HTTPS, passwords, limits, and backups.

## Work on the code

You need Node.js 22.12 or later, and pnpm.

```sh
pnpm install
pnpm run proximity
pnpm run lint
pnpm run typecheck
pnpm run test
```

`pnpm run proximity` gets the pinned proximity service for the tests. For how the parts fit together, see the [architecture overview](docs/architecture-overview.md). For local quirks, see [quirks](docs/quirks.md).

## Licence

[MIT](LICENSE)
