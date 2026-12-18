# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Real, disposable nanobot 0.5.1 WebUI gateway; only the provider's model is scripted."""
import asyncio
import hashlib
import os
import secrets
import signal
import socket
import sys
import threading
from pathlib import Path

# Never run manually in an existing user's nanobot home.
home = Path.home().resolve()
if not (home == Path.cwd() and home.name.startswith("office-nanobot-") and not any(home.iterdir())):
    raise RuntimeError("Launch through test_pl_nano_lab.mjs")
os.umask(0o077)


def loopback_only(event, args):
    if event in ("socket.connect", "socket.bind", "socket.getaddrinfo"):
        host = args[0] if event == "socket.getaddrinfo" else args[1][0]
        if host not in {"127.0.0.1", "::1", "localhost", None}:
            raise OSError("This test only uses loopback")


sys.addaudithook(loopback_only)

from nanobot import __version__
from nanobot.cli.gateway_runtime import _run_gateway
from nanobot.config.loader import get_config_path, save_config
from nanobot.config.schema import Config
from nanobot.providers.base import LLMResponse, ToolCallRequest
from nanobot.providers.openai_compat_provider import OpenAICompatProvider

assert __version__ == "0.5.1", "Install nanobot-ai==0.5.1 in an isolated venv"
assert get_config_path().is_relative_to(home)


async def respond(self, messages, *args, **kwargs):
    text = next(m["content"] for m in reversed(messages) if m["role"] == "user")
    if isinstance(text, list):
        text = " ".join(part.get("text", "") for part in text)
    if "MVO_DELEGATE" in text and messages[-1]["role"] == "user":
        return LLMResponse(content="", tool_calls=[ToolCallRequest(
            id="call_delegate", name="subagent",
            arguments={"action": "create", "label": "Desk test", "task": "LAB_HOLD", "wait": False},
        )], finish_reason="tool_calls")
    if "MVO_DELEGATE" in text:
        text = "Delegated"
    if text.startswith("LAB_HOLD"):
        await asyncio.sleep(30)
    # Confirm the actual file, not just an upload acknowledgement or a staged reference.
    files = [f for f in home.rglob("*.txt") if str(f) in text and not f.is_symlink()]
    answer = "Lab: " + (hashlib.sha256(files[0].read_bytes()).hexdigest()
                        if files else text.split("[Runtime Context")[0].strip()[:120])
    if emit := kwargs.get("on_content_delta"):
        await emit(answer[:4])
        await asyncio.sleep(0.1)
        await emit(answer[4:])
    return LLMResponse(content=answer)


def stop_on_eof():
    # Never leave an orphan gateway behind if the Node test runner exits early.
    os.read(0, 1)
    os.kill(os.getpid(), signal.SIGTERM)


OpenAICompatProvider.chat = OpenAICompatProvider.chat_stream = respond
secret = sys.stdin.readline().strip()
assert len(secret) >= 30
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
named_order = "--named-order" in sys.argv
config = Config.model_validate({
    "agents": {"defaults": {"provider": "custom", "model": "lab-model", "workspace": str(home / "workspace"),
                             **({"modelPreset": "primary", "fallbackModels": ["fast"]} if named_order else {})}},
    "providers": {"custom": {"apiKey": secrets.token_urlsafe(), "apiBase": f"http://127.0.0.1:{port}/v1"}},
    "modelPresets": {
        "fast": {"model": "lab-fast", "provider": "custom"},
        **({"primary": {"model": "lab-model", "provider": "custom", "maxTokens": 2048,
                        "contextWindowTokens": 32768, "temperature": 0.25}} if named_order else {}),
    },
    "channels": {"streaming": True, "websocket": {
        "enabled": True, "host": "127.0.0.1", "port": port, "allowFrom": ["*"],
        "streaming": True, "tokenIssueSecret": secret, "websocketRequiresToken": True,
    }},
    "gateway": {"host": "127.0.0.1", "heartbeat": {"enabled": False}},
    "tools": {"restrictToWorkspace": True},
})
save_config(config)
threading.Thread(target=stop_on_eof, daemon=True).start()
print(f"PORT={port}", flush=True)
_run_gateway(config, port=port, webui_port=port, webui_static_dist=False, health_server_enabled=False)
