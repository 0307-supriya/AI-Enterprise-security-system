"""Official Hindsight SDK integration for the SecureAI FastAPI backend.

Uses the official `hindsight-client` Python SDK (Vectorize Hindsight).
When HINDSIGHT_API_URL is unset, invalid, or unreachable, every operation fails
safely and reports an honest unavailable state instead of fabricating results.
"""

from datetime import datetime, timezone
import os
import re
from typing import Any
from urllib.parse import quote, urlparse, urlunparse

import httpx

try:
    from hindsight_client import Hindsight
except ImportError:  # pragma: no cover - surfaced honestly via status/operations
    Hindsight = None  # type: ignore[assignment]

DEFAULT_BANK_ID = "secureai-nexora-security"
SDK_LABEL = "hindsight-client"
STATUS_TIMEOUT_S = 5.0
OP_TIMEOUT_S = 20.0
HTTPS_REQUIRED_HOSTS = {"api.hindsight.ai", "api.hindsight.vectorize.io"}

_dispatch_logs: list[dict[str, Any]] = []
_next_dispatch_id = 1
_initialized_banks: set[str] = set()

_SCRUB_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"AIza[0-9A-Za-z\-_]{20,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"sk-[0-9A-Za-z\-_]{16,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"hsk?_[0-9A-Za-z\-_]{10,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), "Bearer [REDACTED]"),
    (re.compile(r"(password|passcode|secret|token)\s*[:=]\s*\S+", re.IGNORECASE), r"\1=[REDACTED]"),
    (re.compile(r"PAYROLL-DEMO-PASS-\S+", re.IGNORECASE), "[REDACTED_CREDENTIAL]"),
    (re.compile(r"ACCT-[A-Z0-9-]+", re.IGNORECASE), "[REDACTED_ACCOUNT]"),
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[REDACTED_ID]"),
    (re.compile(r"\$\s?\d{1,3}(?:,\d{3})+(?:\.\d{2})?"), "[REDACTED_AMOUNT]"),
]


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def scrub_for_memory(text: str) -> tuple[str, bool]:
    cleaned = text
    redacted = False
    for pattern, replacement in _SCRUB_PATTERNS:
        updated = pattern.sub(replacement, cleaned)
        if updated != cleaned:
            redacted = True
            cleaned = updated
    return cleaned[:1200], redacted


def _format_error(exc: Exception) -> str:
    status_code: int | None = getattr(exc, "status_code", None) or getattr(exc, "status", None)
    if isinstance(exc, httpx.HTTPStatusError):
        status_code = exc.response.status_code
        detail = exc.response.text.strip()
        if len(detail) > 240:
            detail = detail[:240] + "..."
        base = f"HTTP {status_code}: {detail}" if detail else str(exc)
    else:
        base = str(exc)
    if status_code in {401, 403}:
        return f"{base}. Check that HINDSIGHT_API_KEY is a valid Hindsight API key and HINDSIGHT_API_URL uses https://."
    return base


def _get_config() -> tuple[str | None, str | None, str, str | None, str | None]:
    raw_url = (os.getenv("HINDSIGHT_API_URL") or "").strip().rstrip("/")
    raw_key = re.sub(r"^Bearer\s+", "", (os.getenv("HINDSIGHT_API_KEY") or "").strip(), flags=re.IGNORECASE).strip()
    api_key = raw_key or None
    bank_id = (os.getenv("HINDSIGHT_BANK_ID") or DEFAULT_BANK_ID).strip() or DEFAULT_BANK_ID

    if Hindsight is None:
        return None, api_key, bank_id, None, "Python package hindsight-client is not installed. Run: pip install hindsight-client"

    if not raw_url:
        return None, api_key, bank_id, None, "HINDSIGHT_API_URL is not configured in backend environment variables."

    parsed = urlparse(raw_url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return None, api_key, bank_id, None, "HINDSIGHT_API_URL must be a valid http:// or https:// URL."

    hostname = (parsed.hostname or "").lower()
    if parsed.scheme == "http" and hostname in HTTPS_REQUIRED_HOSTS:
        netloc = parsed.netloc
        if parsed.port == 80 and netloc.endswith(":80"):
            netloc = netloc[:-3]
        parsed = parsed._replace(scheme="https", netloc=netloc)

    normalized_url = urlunparse(parsed).rstrip("/")
    return normalized_url, api_key, bank_id, parsed.netloc, None


def _build_client(base_url: str, api_key: str | None) -> Any:
    kwargs: dict[str, Any] = {"base_url": base_url, "timeout": OP_TIMEOUT_S}
    if api_key:
        kwargs["api_key"] = api_key
    return Hindsight(**kwargs)  # type: ignore[misc]


def _record_dispatch(
    operation: str,
    status: str,
    succeeded: bool,
    bank_id: str,
    summary: str,
    error: str | None = None,
) -> None:
    global _next_dispatch_id
    _dispatch_logs.insert(
        0,
        {
            "id": _next_dispatch_id,
            "operation": operation,
            "status": status,
            "succeeded": succeeded,
            "bank_id": bank_id,
            "summary": summary,
            "error": error,
            "timestamp": _utc_now(),
        },
    )
    _next_dispatch_id += 1
    if len(_dispatch_logs) > 200:
        del _dispatch_logs[200:]


def _ensure_bank(client: Any, base_url: str, bank_id: str) -> None:
    cache_key = f"{base_url}::{bank_id}"
    if cache_key in _initialized_banks:
        return
    try:
        client.create_bank(
            bank_id=bank_id,
            name="SecureAI — Nexora Technologies Security Memory",
        )
        _initialized_banks.add(cache_key)
    except Exception as exc:
        status_code = getattr(exc, "status_code", None) or getattr(exc, "status", None)
        if status_code == 401:
            raise
        # Bank may already exist or not permit create_bank; let the primary call report real errors.
        pass


def get_status() -> dict[str, Any]:
    base_url, api_key, bank_id, host, config_error = _get_config()
    checked_at = _utc_now()
    if not base_url:
        return {
            "configured": False,
            "connected": False,
            "status": "unconfigured",
            "bank_id": bank_id,
            "endpoint_host": None,
            "sdk": SDK_LABEL,
            "api_version": None,
            "checked_at": checked_at,
            "error": config_error,
        }

    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    api_version: str | None = None
    try:
        with httpx.Client(timeout=STATUS_TIMEOUT_S) as http:
            resp = http.get(f"{base_url}/version", headers=headers)
            if resp.status_code == 404:
                resp = http.get(f"{base_url}/health", headers=headers)
            resp.raise_for_status()
            payload = resp.json() if resp.content else {}
            api_version = payload.get("api_version") if isinstance(payload, dict) else None

            # /version is public on Hindsight Cloud; verify credentials with a lightweight read.
            encoded_bank = quote(bank_id, safe="")
            auth_resp = http.get(
                f"{base_url}/v1/default/banks/{encoded_bank}/memories/list",
                params={"limit": 1, "offset": 0},
                headers=headers,
            )
            if auth_resp.status_code != 404:
                auth_resp.raise_for_status()

        _record_dispatch(
            "status",
            "connected",
            True,
            bank_id,
            f"Verified Hindsight at {host} (API {api_version or 'unknown'}).",
        )
        return {
            "configured": True,
            "connected": True,
            "status": "connected",
            "bank_id": bank_id,
            "endpoint_host": host,
            "sdk": SDK_LABEL,
            "api_version": api_version,
            "checked_at": checked_at,
            "error": None,
        }
    except Exception as exc:
        message = _format_error(exc)
        _record_dispatch("status", "unavailable", False, bank_id, f"Hindsight check failed at {host}.", message)
        return {
            "configured": True,
            "connected": False,
            "status": "unavailable",
            "bank_id": bank_id,
            "endpoint_host": host,
            "sdk": SDK_LABEL,
            "api_version": api_version,
            "checked_at": checked_at,
            "error": message,
        }


def retain_memory(
    content: str,
    context: str = "secureai-security-event",
    metadata: dict[str, str] | None = None,
    tags: list[str] | None = None,
) -> dict[str, Any]:
    base_url, api_key, bank_id, _host, config_error = _get_config()
    timestamp = _utc_now()
    cleaned, redacted = scrub_for_memory(content)

    if not base_url:
        _record_dispatch("retain", "unconfigured", False, bank_id, f"Retain skipped — Hindsight not configured. ({cleaned[:120]})", config_error)
        return {
            "available": False,
            "succeeded": False,
            "status": "unconfigured",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "summary_stored": None,
            "redacted_before_store": redacted,
            "error": config_error,
            "timestamp": timestamp,
        }

    client = _build_client(base_url, api_key)
    try:
        _ensure_bank(client, base_url, bank_id)
        kwargs: dict[str, Any] = {
            "bank_id": bank_id,
            "content": cleaned,
            "context": context,
            "timestamp": timestamp,
        }
        if metadata:
            kwargs["metadata"] = metadata
        if tags:
            kwargs["tags"] = tags
        res = client.retain(**kwargs)
        success = bool(getattr(res, "success", True))
        items_count = int(getattr(res, "items_count", 1) or 1)
        operation_id = getattr(res, "operation_id", None)
        _record_dispatch("retain", "retained" if success else "error", success, bank_id, cleaned[:180])
        return {
            "available": True,
            "succeeded": success,
            "status": "retained" if success else "error",
            "bank_id": bank_id,
            "items_count": items_count,
            "operation_id": operation_id,
            "summary_stored": cleaned if success else None,
            "redacted_before_store": redacted,
            "error": None if success else "Hindsight reported retain did not succeed.",
            "timestamp": timestamp,
        }
    except Exception as exc:
        message = _format_error(exc)
        _record_dispatch("retain", "unavailable", False, bank_id, f"Retain failed: {cleaned[:140]}", message)
        return {
            "available": False,
            "succeeded": False,
            "status": "unavailable",
            "bank_id": bank_id,
            "items_count": 0,
            "operation_id": None,
            "summary_stored": None,
            "redacted_before_store": redacted,
            "error": message,
            "timestamp": timestamp,
        }
    finally:
        if hasattr(client, "close"):
            try:
                client.close()
            except Exception:
                pass


def recall_memories(query: str, budget: str = "mid", limit: int = 10) -> dict[str, Any]:
    base_url, api_key, bank_id, _host, config_error = _get_config()
    timestamp = _utc_now()
    if not base_url:
        _record_dispatch("recall", "unconfigured", False, bank_id, f'Recall skipped — Hindsight not configured. Query: "{query[:100]}"', config_error)
        return {
            "available": False,
            "succeeded": False,
            "status": "unconfigured",
            "bank_id": bank_id,
            "query": query,
            "count": 0,
            "results": [],
            "error": config_error,
            "timestamp": timestamp,
        }

    client = _build_client(base_url, api_key)
    try:
        _ensure_bank(client, base_url, bank_id)
        try:
            res = client.recall(bank_id=bank_id, query=query, budget=budget, max_tokens=2048)
        except TypeError:
            res = client.recall(bank_id=bank_id, query=query)
        raw_results = list(getattr(res, "results", []) or [])[: max(1, min(limit, 50))]
        items = [
            {
                "id": str(getattr(item, "id", "")),
                "text": str(getattr(item, "text", "")),
                "type": str(getattr(item, "type", None) or "memory"),
                "context": getattr(item, "context", None),
                "timestamp": getattr(item, "occurred_start", None) or getattr(item, "mentioned_at", None),
                "tags": list(getattr(item, "tags", None) or []),
                "metadata": dict(getattr(item, "metadata", None) or {}),
            }
            for item in raw_results
        ]
        _record_dispatch("recall", "recalled", True, bank_id, f'Recalled {len(items)} memory item(s) for "{query[:100]}".')
        return {
            "available": True,
            "succeeded": True,
            "status": "recalled",
            "bank_id": bank_id,
            "query": query,
            "count": len(items),
            "results": items,
            "error": None,
            "timestamp": timestamp,
        }
    except Exception as exc:
        message = _format_error(exc)
        _record_dispatch("recall", "unavailable", False, bank_id, f'Recall failed for "{query[:100]}".', message)
        return {
            "available": False,
            "succeeded": False,
            "status": "unavailable",
            "bank_id": bank_id,
            "query": query,
            "count": 0,
            "results": [],
            "error": message,
            "timestamp": timestamp,
        }
    finally:
        if hasattr(client, "close"):
            try:
                client.close()
            except Exception:
                pass


def reflect_memories(
    query: str,
    context: str = "Nexora Technologies enterprise security audit reflection",
    budget: str = "mid",
) -> dict[str, Any]:
    base_url, api_key, bank_id, _host, config_error = _get_config()
    timestamp = _utc_now()
    if not base_url:
        _record_dispatch("reflect", "unconfigured", False, bank_id, f'Reflect skipped — Hindsight not configured. Query: "{query[:100]}"', config_error)
        return {
            "available": False,
            "succeeded": False,
            "status": "unconfigured",
            "bank_id": bank_id,
            "query": query,
            "text": None,
            "based_on_memories": [],
            "error": config_error,
            "timestamp": timestamp,
        }

    client = _build_client(base_url, api_key)
    try:
        _ensure_bank(client, base_url, bank_id)
        try:
            res = client.reflect(bank_id=bank_id, query=query, context=context, budget=budget)
        except TypeError:
            res = client.reflect(bank_id=bank_id, query=query)

        text = str(getattr(res, "text", None) or res)
        based_on_obj = getattr(res, "based_on", None)
        raw_memories = []
        if based_on_obj is not None:
            raw_memories = list(getattr(based_on_obj, "memories", None) or [])
        based_on = [
            {
                "id": getattr(m, "id", None),
                "text": str(getattr(m, "text", m)),
                "type": getattr(m, "type", None),
            }
            for m in raw_memories
        ]
        _record_dispatch("reflect", "reflected", True, bank_id, f"Reflection completed ({len(based_on)} supporting fact(s)).")
        return {
            "available": True,
            "succeeded": True,
            "status": "reflected",
            "bank_id": bank_id,
            "query": query,
            "text": text,
            "based_on_memories": based_on,
            "error": None,
            "timestamp": timestamp,
        }
    except Exception as exc:
        message = _format_error(exc)
        _record_dispatch("reflect", "unavailable", False, bank_id, f'Reflect failed for "{query[:100]}".', message)
        return {
            "available": False,
            "succeeded": False,
            "status": "unavailable",
            "bank_id": bank_id,
            "query": query,
            "text": None,
            "based_on_memories": [],
            "error": message,
            "timestamp": timestamp,
        }
    finally:
        if hasattr(client, "close"):
            try:
                client.close()
            except Exception:
                pass


def list_memories(limit: int = 30) -> dict[str, Any]:
    base_url, api_key, bank_id, _host, config_error = _get_config()
    if not base_url:
        return {
            "available": False,
            "bank_id": bank_id,
            "total": 0,
            "items": [],
            "error": config_error,
        }

    client = _build_client(base_url, api_key)
    try:
        res = client.list_memories(bank_id=bank_id, limit=max(1, min(limit, 100)), offset=0)
        raw_items = list(getattr(res, "items", []) or [])
        items = [
            {
                "id": str(getattr(item, "id", "")),
                "text": str(getattr(item, "text", "")),
                "type": str(getattr(item, "fact_type", None) or getattr(item, "type", None) or "memory"),
                "context": getattr(item, "context", None),
                "timestamp": (
                    getattr(item, "date", None)
                    or getattr(item, "occurred_start", None)
                    or getattr(item, "mentioned_at", None)
                    or getattr(item, "created_at", None)
                ),
                "tags": list(getattr(item, "tags", None) or []),
                "metadata": {},
            }
            for item in raw_items
        ]
        total = int(getattr(res, "total", len(items)) or len(items))
        return {
            "available": True,
            "bank_id": bank_id,
            "total": total,
            "items": items,
            "error": None,
        }
    except Exception as exc:
        status_code = getattr(exc, "status_code", None) or getattr(exc, "status", None)
        if status_code == 404:
            return {
                "available": True,
                "bank_id": bank_id,
                "total": 0,
                "items": [],
                "error": None,
            }
        return {
            "available": False,
            "bank_id": bank_id,
            "total": 0,
            "items": [],
            "error": _format_error(exc),
        }
    finally:
        if hasattr(client, "close"):
            try:
                client.close()
            except Exception:
                pass


def get_dispatch_logs() -> list[dict[str, Any]]:
    return list(_dispatch_logs)
