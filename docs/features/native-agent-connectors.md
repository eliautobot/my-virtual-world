<!-- My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE). -->
# Native connections in My Virtual World

In **Agent Providers**, choose an existing platform and a connection scope.
Use a personal connection for your own credentials. An installation connection
is managed by an administrator and may serve shared agents; it is not a private
copy of the upstream chats. Members should use direct public TLS endpoints.
Only administrators may configure access to a private server. Do not put tokens,
passwords, or one-time pairing codes in the saved address. Set them through the
credential fields instead.

The World loads the provider's agents, not a generic model pretending to be the
agent. Display names can change without changing a desk's identity. A private
connection stays with its account. Removed desks are retired; a failed or
malformed list is not confirmation that the agents were deleted.

| Provider | Connection and prerequisites | Boundaries |
| --- | --- | --- |
| OpenClaw | Gateway WebSocket address and a token or password to pair the server's device. Approve that device in OpenClaw when prompted. | Chat only omits admin access. Native projects, branching, session edits, live output and approvals depend on the methods and scopes advertised by the gateway. A refused run-specific Stop is not silently widened to a session-wide abort. |
| Hermes | Server URL and either a session token or backend username/password. | Profiles become agents. Full access is needed for provider changes. Chat still uses the World source tag and city context. |
| MausBot | Server address and one-time pairing code from Devices. | Pairing grants determine management rights. Native uploads are limited to 100 MiB per file and 10 MiB per image. |
| nanobot | Enable WebUI and the WebSocket channel; use the WebUI origin and password. | Uses the gateway's WebUI attachment policy and model presets. Pairing approvals are channel authorizations, not tool approvals. Telegram and other private channel chats are not imported. |
| Agent Zero | Server origin and External Services API key. Optionally select a project, profile and lifetime. | Standard uses the external API; replies arrive at completion. Up to 24 MiB combined per message. Enhanced controls require the optional handler below. |
| Letta | Cloud or self-hosted server origin and API key; optionally restrict to one agent ID. | Full access is required for approvals and cancelling a conversation. Stop is conversation-wide and requires server support, including Redis and run tracking. Four PNG, JPEG or WebP images, up to 8 MiB combined. |
| Paperclip | Board origin, operator API key, company UUID and optional agent UUID. | Uses the board's Agent Chat, not a private copy. Live execution updates are not token streaming. Only a verified completed reply counts as the answer. Ten files, each strictly below 10 MiB. |

Running nanobot, Agent Zero, Letta and Paperclip requires connection-manager
access. A connection's own **Chat only** mode further restricts what that
manager may change. Unsafe, ambiguous or privileged approvals must be reviewed
in the provider itself.

## Optional Agent Zero enhancement

An operator on a trusted private **Agent Zero v2.16** installation can review
and install [the compatible native handler](../../integrations/agent-zero/mvo.py)
at `usr/api/mvo.py` on that server. Keep the filename: the handler uses the
same API contract as My Virtual Office. Enable **Enhanced** on that connection
only after the handler is available. The API key is operator-level: the handler
adds context discovery, streaming, model presets and non-destructive Stop.
Do not enable it on an untrusted shared instance. If compatibility checks fail,
use Standard. Standard never substitutes conversation deletion for Stop.

## Files and diagnosis

An original uploaded to the World and a verified provider delivery are distinct.
Native limits and format checks still apply. An oversized file does not cause a
write into a service user's home, a provider path or a guessed shared folder.
If delivery fails or cannot be confirmed, check the native conversation
before resending. The World does not retry an uncertain chat submission.

When changing a provider's server address, re-enter its credential or supply
a new one-time pairing code. Wait for active responses to finish before
reconnecting. If a connection starts but a feature is missing, check native
service support, effective permissions and the connection's access level.
Approving a device outside the World may require another connection check.

Provider regression checks with disposable, offline or loopback fixtures:

```sh
node --test tests/mvo-adapters*.test.mjs tests/unit/{connections,providers,chat-scrollback,inline-attachments}.test.mjs
```

These tests do not attest to a real account's limits or entitlements.
