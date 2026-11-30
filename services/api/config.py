"""Runtime settings. Environment variables are read before any path fallback."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPT_FILES = ("vision-system.txt", "vision-checks.txt")


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    try:
        return float(raw) if raw else default
    except ValueError:
        return default


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def _keep_alive(raw: str) -> int | str:
    """Ollama keep_alive: a plain number is seconds (negative = keep loaded forever), else a duration like '30m'."""
    try:
        return int(raw)
    except ValueError:
        return raw


def _has_prompts(directory: Path) -> bool:
    return all((directory / name).is_file() for name in PROMPT_FILES)


def resolve_prompt_dir() -> Path:
    """PROMPT_DIR wins; otherwise walk up from this file (any depth) looking for prompts/."""
    env = os.environ.get("PROMPT_DIR")
    if env:
        return Path(env)
    for parent in (HERE, *HERE.parents):
        candidate = parent / "prompts"
        if _has_prompts(candidate):
            return candidate
    return Path("/prompts")


def resolve_reference_dir() -> Path:
    env = os.environ.get("REFERENCE_DIR")
    if env:
        return Path(env)
    return HERE / "reference"


@dataclass(frozen=True)
class Settings:
    ollama_base_url: str
    model: str
    prompt_dir: Path
    reference_dir: Path
    max_upload_bytes: int
    max_pixels: int
    model_long_side: int
    analysis_deadline_s: float
    model_call_timeout_s: float
    num_predict: int
    num_ctx: int
    json_attempts: int
    keep_alive: int | str


def load_settings() -> Settings:
    return Settings(
        ollama_base_url=os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11436").rstrip("/"),
        model=os.environ.get("OLLAMA_MODEL", "qwen3-vl:4b-instruct-q4_K_M"),
        prompt_dir=resolve_prompt_dir(),
        reference_dir=resolve_reference_dir(),
        max_upload_bytes=_env_int("MAX_UPLOAD_BYTES", 10 * 1024 * 1024),
        max_pixels=_env_int("MAX_PIXELS", 24_000_000),
        model_long_side=_env_int("MODEL_LONG_SIDE", 1280),
        analysis_deadline_s=_env_float("ANALYSIS_DEADLINE_S", 150.0),
        model_call_timeout_s=_env_float("MODEL_CALL_TIMEOUT_S", 90.0),
        num_predict=_env_int("OLLAMA_NUM_PREDICT", 1200),
        num_ctx=_env_int("OLLAMA_NUM_CTX", 8192),
        json_attempts=_env_int("MODEL_JSON_ATTEMPTS", 2),
        keep_alive=_keep_alive(os.environ.get("OLLAMA_KEEP_ALIVE", "-1")),
    )
