# zot continuous on Vercel

Run your own [zot](https://zot.sh) agent in the cloud and chat with it from [web.zot.sh](https://web.zot.sh).

The agent runs in a Vercel Sandbox. By default, conversations are stored in PostgreSQL (for example [Neon](https://neon.tech)), so they survive sandbox replacement. New deployments can opt into experimental SQLite on a Vercel Drive.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/patriceckhart/zot-continuous-vercel&env=CONTROL_API_TOKEN,ZOT_HOST_TOKEN,ZOT_CONTINUOUS_POSTGRES_DSN,ZOT_WEB_ORIGIN,ZOT_MODEL)

## What you need

- A Vercel account with Sandbox access
- A PostgreSQL database, for example a free Neon project, or an existing Vercel Drive for experimental SQLite
- An Anthropic or OpenAI API key, or an existing Claude or ChatGPT subscription login

## Setup

### 1. Deploy

Click **Deploy with Vercel** above, or import this repository in Vercel with the framework preset **Other**.

### 2. Add environment variables

In Vercel, open **Settings > Environment Variables** and add these for **Production**:

| Variable | Value |
| --- | --- |
| `CONTROL_API_TOKEN` | A random secret, at least 32 characters. Used to start and stop the agent. |
| `ZOT_HOST_TOKEN` | A different random secret, at least 32 characters. Used to log in from web.zot.sh. |
| `ZOT_CONTINUOUS_POSTGRES_DSN` | PostgreSQL only. Your database URL must include `sslmode=verify-full` or `sslmode=require`. |
| `ZOT_POSTGRES_TRUST_REMOTE_DURABILITY` | `true` when using Neon |
| `ZOT_WEB_ORIGIN` | An exact HTTPS origin such as `https://web.zot.sh`, `native` for requests without an `Origin` header, or `*` to accept every origin. |
| `ZOT_PROVIDER` | `anthropic`, `openai`, or `openai-codex` |
| `ZOT_MODEL` | For example `claude-sonnet-4-6` |
| `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` | Your API key for the selected provider |

#### SQLite with a Claude subscription and a native iPhone app

Import the repository manually rather than using the Deploy button, which asks for a PostgreSQL DSN. From a local checkout, sign in to the Vercel CLI, link the checkout to the deployed project, and create a [Vercel Drive](https://vercel.com/docs/sandbox/concepts/drives):

```sh
bunx vercel login
bunx vercel link --project zot-continuous-vercel
bunx vercel drives get-or-create drive-data
```

Select the same Vercel team and project as the production deployment. Confirm that `drive-data` appears in the project's **Drives** page. Do not create a separate sandbox to mount the Drive. Zot mounts it automatically, and a second writable mount would block startup.

Set these Production environment variables:

```dotenv
ZOT_STORE_BACKEND=sqlite
ZOT_SQLITE_DRIVE=drive-data
ZOT_WEB_ORIGIN=*
ZOT_PROVIDER=anthropic
ZOT_MODEL=claude-sonnet-4-6
CONTROL_API_TOKEN=<first random secret>
ZOT_HOST_TOKEN=<second random secret>
CLAUDE_OAUTH_JSON={"access_token":"...","refresh_token":"...","expiry":"..."}
```

Run `openssl rand -hex 32` twice for the two distinct tokens. Use the `oauth` object from your local zot `auth.json`, not the whole file. Save the OAuth JSON and both tokens as secrets. Leave `ANTHROPIC_API_KEY` and the PostgreSQL variables unset for this setup. See [subscription login](#use-a-claude-or-chatgpt-subscription-instead-of-an-api-key) for refresh limitations.

If `ZOT_SQLITE_DRIVE` already exists, edit it instead of adding a duplicate. Its value is the Drive name, not the ID or mount path. If startup reports `Cannot access ZOT_SQLITE_DRIVE`, check that the Drive exists in the deployed project's team and project and that the current Production deployment has the matching value. Redeploy after changing environment variables.

The sandbox starts in the Drive's region and mounts it read-write at `/zot-data`. `ZOT_STORE_NAME` selects a directory on the Drive and defaults to `main`. Stop the existing sandbox before changing backends or Drives.

SQLite persists conversations, not the temporary checkout or credentials. Switching backends does not migrate data. Only one sandbox can mount the Drive read-write at a time. SQLite runs in strict durability mode, but crash durability on Vercel Drives has not been verified. Use PostgreSQL for production data until Drive-backed WAL recovery and durability are validated.

Set `ZOT_WEB_ORIGIN` to the literal `*` in Vercel to allow browser, WebView, and native WebSocket clients from any origin. Any website can then attempt a connection, but zot still requires `ZOT_HOST_TOKEN`. Keep it private. For clients that never send `Origin`, `native` is a more restrictive option. Redeploy and restart the sandbox after changing this setting.

Generate a secret in the terminal:

```sh
openssl rand -hex 32
```

Redeploy after changing variables.

### 3. Start the agent

```sh
curl -X POST https://YOUR-PROJECT.vercel.app/api \
  -H "Authorization: Bearer YOUR_CONTROL_API_TOKEN"
```

Starting takes up to a minute. The response contains a `websocketUrl`.

### 4. Connect

Enter the returned `websocketUrl` (`wss://…`) and `ZOT_HOST_TOKEN` in your client. Do not use the `.vercel.app` control URL or `CONTROL_API_TOKEN` to connect. Use `*` to connect from both your iPhone app and [web.zot.sh](https://web.zot.sh).

With Fluid Compute enabled, save `wss://YOUR-PROJECT.vercel.app/api/ws` as a stable client URL. It forwards to the currently running sandbox without starting one. Use the same `ZOT_HOST_TOKEN`. Vercel closes connections at the function's duration limit, so reconnect using the same URL.

A status request (`GET /api`) can return `websocketUrl: null` when no sandbox is ready. It does not start a sandbox. Use `POST /api` to start one, and check the returned URL again after replacing it.

## Everyday use

**Check status**

```sh
curl https://YOUR-PROJECT.vercel.app/api \
  -H "Authorization: Bearer YOUR_CONTROL_API_TOKEN"
```

**Stop the agent**

```sh
curl -X DELETE https://YOUR-PROJECT.vercel.app/api \
  -H "Authorization: Bearer YOUR_CONTROL_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"discardWorkspace":true}'
```

Your conversations stay in the database. Files in the sandbox are deleted. Start again with step 3.

The sandbox also stops automatically after 30 minutes by default. Change this with `ZOT_SANDBOX_TIMEOUT_SECONDS`.

## Optional settings

### Use a Claude or ChatGPT subscription instead of an API key

Leave the API key empty and set one of these:

```dotenv
# Claude subscription
ZOT_PROVIDER=anthropic
CLAUDE_OAUTH_JSON={"access_token":"...","refresh_token":"...","expiry":"2026-12-01T00:00:00Z"}

# ChatGPT / Codex subscription
ZOT_PROVIDER=openai-codex
CODEX_OAUTH_JSON={"access_token":"...","refresh_token":"...","expiry":"2026-12-01T00:00:00Z","account_id":"..."}
```

The value is the `oauth` object from your local zot `auth.json` for that provider, not the whole file.

**Note:** zot renews these tokens while running, but renewed tokens are lost when the sandbox stops. If the next start fails to log in, log in again locally and update the variable.

> **Note on subscription login.** The OAuth client IDs used are the ones published in Anthropic's Claude Code CLI, OpenAI's Codex CLI, Kimi Code CLI, xAI's device flow, and GitHub Copilot's device-code flow. Reusing them from a third-party tool may be against their terms of service and may be revoked at any time. Use it at your own risk; the API-key flow is the safe default.

### Work on a GitHub repository

```dotenv
GIT_REPOSITORY=owner/repository
GIT_BRANCH=main
GITHUB_TOKEN=<token with access to that repository>
```

The branch is cloned when the agent starts. By default the agent can only read files (`ZOT_TOOLS=read,glob`). To let it edit code and run commands:

```dotenv
ZOT_TOOLS=read,glob,write,edit,bash
GIT_ALLOW_PUSH=true
```

**Push your work before stopping.** Unpushed changes are lost with the sandbox.

### All other variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `ZOT_STORE_NAME` | `main` | Name of the conversation store in the database |
| `ZOT_SANDBOX_NAME` | `zot-continuous` | Name of the sandbox in Vercel |
| `ZOT_SANDBOX_TIMEOUT_SECONDS` | `1800` | Runtime before automatic stop, 60 to 18000, subject to your Vercel plan |
| `ZOT_VERSION` / `ZOT_ARCHIVE_SHA256` | pinned in `src/config.ts` | Use another zot release. Set both together. |
| `ALLOW_PREVIEW_CONTROL` | `false` | Allow preview deployments to control the sandbox |

See `.env.example` for a complete template.

## Good to know

- **One agent per deployment.** Do not point two deployments at the same database store.
- **Keep both tokens secret.** `CONTROL_API_TOKEN` controls the sandbox, `ZOT_HOST_TOKEN` gives full access to the agent. If one leaks, replace it in Vercel and redeploy.
- **The agent can see its own secrets.** With `bash` enabled it can read the API key, database URL and GitHub token inside the sandbox. Only use repositories and prompts you trust.
- **Not always on.** The sandbox stops after its timeout. Queued work continues the next time you start it.
- **Database connection lost?** The agent stops. Start it again.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Redirecting...` | Check the URL. It must end in `/api`, not `//api`. |
| `401` | Wrong `CONTROL_API_TOKEN`, or the variable was added without redeploying. |
| `400` with a variable name | That variable is missing or invalid. |
| `409` | The sandbox is stopped or unhealthy. Stop it with `DELETE`, then start again. |
| web.zot.sh does not connect | Check `ZOT_HOST_TOKEN` and that `ZOT_WEB_ORIGIN` is exactly `https://web.zot.sh`. |

## Development

```sh
bun install
bun run check
bun run test
```

Tests run locally only. They do not create sandboxes or call any paid service.

## Links

- [zot](https://zot.sh)
- [zot continuous documentation](https://github.com/patriceckhart/zot/blob/main/docs/continuous.md)
- [Vercel Sandbox](https://vercel.com/docs/sandbox)

## License

MIT
