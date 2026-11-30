"""Test harness: the real VisionPipeline talks to a scripted Ollama over httpx.MockTransport.

Unit tests only. Runtime predictions always come from the real model; nothing here is reachable from main.
"""
from __future__ import annotations

import asyncio
import io
import json
import sys
import time
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import main  # noqa: E402
from ollama_client import OllamaClient  # noqa: E402
from vision import VisionPipeline  # noqa: E402


class ScriptedOllama:
    """Returns queued /api/chat payloads in order; records requests."""

    def __init__(self):
        self.replies: list = []
        self.requests: list[dict] = []
        self.warmups: list[dict] = []
        self.scan_requests: list[dict] = []
        self.scan_replies: list = []
        self.models = [main.settings.model]

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/generate":
            self.warmups.append(json.loads(request.content))
            return httpx.Response(200, json={"model": self.models[0], "done": True})
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": m, "model": m} for m in self.models]})
        body = json.loads(request.content)
        if "sharps" in body.get("format", {}).get("properties", {}):
            self.scan_requests.append(body)
            reply = self.scan_replies.pop(0) if self.scan_replies else {"sharps": []}
            return httpx.Response(200, json={"message": {"role": "assistant", "content": json.dumps(reply)}})
        self.requests.append(body)
        reply = self.replies.pop(0) if self.replies else {"items": [], "scene_objects": []}
        if isinstance(reply, Exception):
            raise reply
        if isinstance(reply, httpx.Response):
            return reply
        content = reply if isinstance(reply, str) else json.dumps(reply)
        return httpx.Response(200, json={"message": {"role": "assistant", "content": content}})


@pytest.fixture()
def ollama():
    return ScriptedOllama()


@pytest.fixture()
def client(ollama):
    transport = httpx.MockTransport(ollama.handler)
    oc = OllamaClient(main.settings.ollama_base_url, main.settings.model,
                      httpx.AsyncClient(base_url=main.settings.ollama_base_url, transport=transport),
                      keep_alive=main.settings.keep_alive)
    main.state.client = oc
    main.state.pipeline = VisionPipeline(main.settings, oc)
    main.state.model_lock = asyncio.Semaphore(1)
    with TestClient(main.app) as c:
        yield c
    main.state.client = None
    main.state.pipeline = None


def jpeg_bytes(size=(640, 480), color=(200, 180, 40), exif_orientation: int | None = None) -> bytes:
    img = Image.new("RGB", size, color)
    buf = io.BytesIO()
    if exif_orientation:
        exif = Image.Exif()
        exif[0x0112] = exif_orientation
        img.save(buf, format="JPEG", exif=exif)
    else:
        img.save(buf, format="JPEG")
    return buf.getvalue()


def analyse(client, ollama, replies, area_id="bkk-bang-na", image=None):
    ollama.replies = list(replies)
    resp = client.post("/v1/analyses", data={"area_id": area_id},
                       files={"image": ("photo.jpg", image or jpeg_bytes(), "image/jpeg")})
    assert resp.status_code == 202, resp.text
    body = resp.json()
    assert body["status_url"] == f"/v1/analyses/{body['analysis_id']}"
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        job = client.get(body["status_url"]).json()
        if job["status"] in ("completed", "failed"):
            return job
        time.sleep(0.02)
    raise AssertionError("job did not finish")


def det(*items, scene=()):
    return {
        "items": [{"waste_type_code": c, "bbox": b} for c, b in items],
        "scene_objects": [{"object_code": c, "bbox": b} for c, b in scene],
    }
