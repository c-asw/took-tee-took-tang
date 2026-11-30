"""Thin adapter over the Ollama HTTP API."""
from __future__ import annotations

import json
import time
from typing import Any

import httpx


class ModelError(Exception):
    """Inference failed; distinct from an empty scene."""

    def __init__(self, detail: str, message: str, retryable: bool = True):
        super().__init__(detail)
        self.detail = detail
        self.message = message
        self.retryable = retryable


class InvalidModelJSON(Exception):
    pass


class OllamaClient:
    def __init__(self, base_url: str, model: str, client: httpx.AsyncClient | None = None,
                 keep_alive: int | str = -1):
        self.base_url = base_url
        self.model = model
        self.keep_alive = keep_alive
        self._client = client or httpx.AsyncClient(base_url=base_url)
        self._tags_cache: tuple[float, bool] | None = None

    async def aclose(self) -> None:
        await self._client.aclose()

    async def warm_up(self, timeout: float = 120.0) -> bool:
        """Load the model into memory now and pin it for keep_alive (an empty prompt only loads)."""
        try:
            resp = await self._client.post("/api/generate", json={"model": self.model, "keep_alive": self.keep_alive},
                                           timeout=httpx.Timeout(timeout, connect=3.0))
            return resp.status_code == 200
        except httpx.HTTPError:
            return False

    async def model_available(self, ttl: float = 5.0) -> bool:
        now = time.monotonic()
        if self._tags_cache and now - self._tags_cache[0] < ttl:
            return self._tags_cache[1]
        try:
            resp = await self._client.get("/api/tags", timeout=2.5)
            resp.raise_for_status()
            names = {m.get("name") for m in resp.json().get("models", [])} | {
                m.get("model") for m in resp.json().get("models", [])
            }
            ok = self.model in names
        except (httpx.HTTPError, ValueError):
            ok = False
        self._tags_cache = (now, ok)
        return ok

    async def chat_json(
        self,
        system: str,
        user: str,
        images_b64: list[str],
        schema: dict[str, Any],
        timeout: float,
        num_predict: int,
        num_ctx: int,
    ) -> dict[str, Any]:
        body = {
            "model": self.model,
            "stream": False,
            "format": schema,
            "keep_alive": self.keep_alive,
            "options": {"temperature": 0, "seed": 0, "num_predict": num_predict, "num_ctx": num_ctx},
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user, "images": images_b64},
            ],
        }
        try:
            resp = await self._client.post("/api/chat", json=body, timeout=httpx.Timeout(timeout, connect=3.0))
        except httpx.ConnectError as exc:
            raise ModelError("ollama_unreachable", "เชื่อมต่อบริการโมเดลไม่ได้ ลองใหม่อีกครั้ง") from exc
        except httpx.TimeoutException as exc:
            raise ModelError("model_timeout", "โมเดลใช้เวลานานเกินกำหนด ลองใหม่อีกครั้ง") from exc
        except httpx.HTTPError as exc:
            raise ModelError("ollama_transport_error", "การเชื่อมต่อบริการโมเดลขัดข้อง") from exc
        if resp.status_code == 404:
            raise ModelError("model_not_found", f"ไม่พบโมเดล {self.model} บนเครื่องที่ให้บริการ", retryable=False)
        if resp.status_code >= 400:
            raise ModelError(f"ollama_http_{resp.status_code}", "บริการโมเดลตอบกลับผิดพลาด")
        try:
            content = resp.json()["message"]["content"]
            parsed = json.loads(content)
        except (ValueError, KeyError, TypeError) as exc:
            raise InvalidModelJSON(str(exc)) from exc
        if not isinstance(parsed, dict):
            raise InvalidModelJSON("top-level JSON is not an object")
        return parsed
