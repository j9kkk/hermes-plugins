"""Official per-1M token USD pricing engine for Agent Monitor.

Supports date-tiered official pricing, channel discount multipliers, canonical
model ID normalization, and persistent user edits in ``pricing.json``.
"""
from __future__ import annotations

import copy
import json
import logging
import math
import os
import shutil
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping, Optional

from .paths import safe_float
from .pricing_catalog import DEFAULT_PRICING_CONFIG, RATE_FIELDS
from .pricing_normalize import (
    DATED_SUFFIX_RE,
    _BEDROCK_PREFIX_RE,
    _BEDROCK_VERSION_RE,
    _LOCAL_ENGINES,
    _LOCAL_HOSTS,
    _LOCAL_INFERENCE_PORTS,
    _O_MODEL_RE,
    _PROXY_PREFIXES,
    _SUFFIX_RE_DATE,
    _SUFFIX_RE_FAST,
    _SUFFIX_RE_TAG,
    _URL_HOST_RE,
    _VENDOR_ALIASES,
    _extract_bare_model,
    _is_local_base_url,
    _is_local_host,
    _is_private_lan_host,
    _is_proprietary_cloud_model,
    _lookup_catalog_key,
    _normalize_vendor_label,
    _parse_base_url_host_port,
    _strip_model_suffixes,
    canonicalize_model,
    is_local_inference,
    resolve_vendor,
)

logger = logging.getLogger(__name__)
_PRICING_SCHEMA_VERSION = 2
_RATE_FIELDS = RATE_FIELDS


def _parse_iso_ms(val: Any) -> Optional[float]:
    s = str(val or "").strip()
    if not s:
        return None
    try:
        if len(s) == 10:
            dt = datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        else:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp() * 1000.0
    except ValueError:
        return None


def _parse_strict_rate(val: Any, field: str, *, allow_zero: bool = True, max_val: float = 100000.0) -> float:
    if isinstance(val, bool):
        raise ValueError(f"{field} must be a valid number")
    try:
        num = float(val)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field} must be a valid number") from exc
    if not math.isfinite(num):
        raise ValueError(f"{field} must be finite")
    if allow_zero:
        if num < 0 or num > max_val:
            raise ValueError(f"{field} must be between 0 and {max_val}")
    else:
        if num <= 0 or num > max_val:
            raise ValueError(f"{field} must be > 0 and <= {max_val}")
    return num


def _iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _float_eq(a: Any, b: Any, tol: float = 1e-9) -> bool:
    return abs(safe_float(a, 0.0) - safe_float(b, 0.0)) <= tol


def _model_entry_matches(candidate: Mapping[str, Any], baseline: Mapping[str, Any]) -> bool:
    for field in _RATE_FIELDS:
        if field in candidate and candidate[field] is not None:
            if not _float_eq(candidate[field], baseline.get(field, 0.0)):
                return False
    if "provider" in candidate and candidate["provider"] is not None:
        if str(candidate["provider"]).strip() != str(baseline.get("provider") or "").strip():
            return False
    if "note" in candidate and candidate["note"] is not None:
        if str(candidate["note"]) != str(baseline.get("note") or ""):
            return False
    if "sourceUrl" in candidate and candidate["sourceUrl"] is not None:
        if str(candidate["sourceUrl"]).strip() != str(baseline.get("sourceUrl") or "").strip():
            return False
    return True


def _sanitize_model_patch(
    mk: str,
    entry: Mapping[str, Any],
    *,
    fallback: Optional[Mapping[str, Any]] = None,
    strict: bool = True,
) -> dict[str, Any]:
    base = fallback or {
        "provider": "Custom",
        "input": 0.0,
        "output": 0.0,
        "cacheRead": 0.0,
        "cacheWrite": 0.0,
        "note": "",
    }
    nxt: dict[str, Any] = {
        "provider": str(base.get("provider") or "Custom").strip() or "Custom",
        "input": safe_float(base.get("input"), 0.0),
        "output": safe_float(base.get("output"), 0.0),
        "cacheRead": safe_float(base.get("cacheRead"), 0.0),
        "cacheWrite": safe_float(base.get("cacheWrite"), 0.0),
        "note": str(base.get("note") or ""),
    }
    if base.get("sourceUrl"):
        nxt["sourceUrl"] = str(base["sourceUrl"]).strip()
    if base.get("syncedFrom"):
        nxt["syncedFrom"] = str(base["syncedFrom"]).strip()
    if isinstance(base.get("tiers"), list) and base.get("tiers"):
        nxt["tiers"] = copy.deepcopy(base["tiers"])

    for field in _RATE_FIELDS:
        if field in entry and entry[field] is not None:
            if strict:
                nxt[field] = _parse_strict_rate(
                    entry[field], f"models.{mk}.{field}", allow_zero=True, max_val=100000.0
                )
            else:
                val = safe_float(entry[field], -1.0)
                if math.isfinite(val) and 0.0 <= val <= 100000.0:
                    nxt[field] = val
    if "provider" in entry and entry["provider"] is not None:
        if strict and not isinstance(entry["provider"], str):
            raise ValueError(f"models.{mk}.provider must be a string")
        if isinstance(entry["provider"], str):
            cleaned_prov = entry["provider"].strip()
            if cleaned_prov:
                nxt["provider"] = cleaned_prov
    if "note" in entry and entry["note"] is not None:
        if strict and not isinstance(entry["note"], str):
            raise ValueError(f"models.{mk}.note must be a string")
        if isinstance(entry["note"], str):
            nxt["note"] = entry["note"]
    if "sourceUrl" in entry and entry["sourceUrl"] is not None:
        if strict and not isinstance(entry["sourceUrl"], str):
            raise ValueError(f"models.{mk}.sourceUrl must be a string")
        if isinstance(entry["sourceUrl"], str):
            su = entry["sourceUrl"].strip()
            if su:
                nxt["sourceUrl"] = su
            else:
                nxt.pop("sourceUrl", None)
    if "syncedFrom" in entry and isinstance(entry["syncedFrom"], str):
        sf = entry["syncedFrom"].strip()
        if sf:
            nxt["syncedFrom"] = sf

    any_rate_changed = any(
        field in entry and entry[field] is not None and not _float_eq(nxt[field], base.get(field, 0.0))
        for field in _RATE_FIELDS
    )
    prev_cleared = bool(base.get("clearTiers"))
    explicit_clear = entry.get("clearTiers")
    if explicit_clear is True or (explicit_clear is not False and (prev_cleared or any_rate_changed)):
        nxt.pop("tiers", None)
        nxt["clearTiers"] = True
    elif explicit_clear is False:
        nxt.pop("clearTiers", None)
    return nxt


def _default_state() -> dict[str, Any]:
    return {
        "schemaVersion": _PRICING_SCHEMA_VERSION,
        "version": DEFAULT_PRICING_CONFIG["version"],
        "usdToCny": DEFAULT_PRICING_CONFIG["usdToCny"],
        "fxMeta": {
            "source": "builtin",
            "updatedAt": "",
            "manual": False,
        },
        "channelMultipliers": {},
        "syncedCatalog": {
            "source": "",
            "updatedAt": "",
            "models": {},
        },
        "userOverrides": {},
        "customModels": {},
    }


def _normalize_fx_meta(raw: Any, usd_to_cny: float) -> dict[str, Any]:
    default_fx = DEFAULT_PRICING_CONFIG["usdToCny"]
    if isinstance(raw, Mapping):
        src = str(raw.get("source") or "").strip() or (
            "manual" if not _float_eq(usd_to_cny, default_fx, tol=1e-6) else "builtin"
        )
        updated_at = str(raw.get("updatedAt") or "").strip()
        manual = bool(raw.get("manual")) if "manual" in raw else (src == "manual")
        return {"source": src, "updatedAt": updated_at, "manual": manual}
    if not _float_eq(usd_to_cny, default_fx, tol=1e-6):
        return {"source": "manual", "updatedAt": "", "manual": True}
    return {"source": "builtin", "updatedAt": "", "manual": False}


def _parse_state_from_dict(parsed: Mapping[str, Any], *, strict: bool = False) -> dict[str, Any]:
    """Parse either v2 layered schema or legacy v1 flat pricing.json into normalized v2 state."""
    state = _default_state()
    default_models = DEFAULT_PRICING_CONFIG["models"]
    default_channels = DEFAULT_PRICING_CONFIG["channelMultipliers"]

    if "usdToCny" in parsed and parsed["usdToCny"] is not None:
        if strict:
            state["usdToCny"] = _parse_strict_rate(
                parsed["usdToCny"], "usdToCny", allow_zero=False, max_val=1000.0
            )
        else:
            fx = safe_float(parsed.get("usdToCny"), 0.0)
            if math.isfinite(fx) and 0.0 < fx <= 1000.0:
                state["usdToCny"] = fx
    state["fxMeta"] = _normalize_fx_meta(parsed.get("fxMeta"), state["usdToCny"])
    if state["fxMeta"].get("source") == "builtin" and not state["fxMeta"].get("manual"):
        state["usdToCny"] = DEFAULT_PRICING_CONFIG["usdToCny"]

    cm = parsed.get("channelMultipliers")
    if cm is not None:
        if strict and not isinstance(cm, Mapping):
            raise ValueError("channelMultipliers must be a JSON object")
        if isinstance(cm, Mapping):
            for ch, val in cm.items():
                ch_key = str(ch or "").strip().lower()
                if not ch_key:
                    if strict:
                        raise ValueError("channelMultipliers keys must be non-empty")
                    continue
                if strict:
                    num = _parse_strict_rate(val, f"channelMultipliers.{ch_key}", allow_zero=True, max_val=100.0)
                else:
                    num = safe_float(val, -1.0)
                    if not (math.isfinite(num) and 0.0 <= num <= 100.0):
                        continue
                if ch_key in default_channels and _float_eq(num, default_channels[ch_key]):
                    continue
                state["channelMultipliers"][ch_key] = num

    schema_ver = parsed.get("schemaVersion")
    is_v2 = isinstance(schema_ver, int) and not isinstance(schema_ver, bool) and schema_ver >= 2

    if is_v2:
        raw_synced = parsed.get("syncedCatalog")
        if raw_synced is not None:
            if strict and not isinstance(raw_synced, Mapping):
                raise ValueError("syncedCatalog must be a JSON object")
            if isinstance(raw_synced, Mapping):
                state["syncedCatalog"]["source"] = str(raw_synced.get("source") or "").strip()
                state["syncedCatalog"]["updatedAt"] = str(raw_synced.get("updatedAt") or "").strip()
                s_models = raw_synced.get("models")
                if s_models is not None:
                    if strict and not isinstance(s_models, Mapping):
                        raise ValueError("syncedCatalog.models must be a JSON object")
                    if isinstance(s_models, Mapping):
                        for mk_raw, entry in s_models.items():
                            mk = str(mk_raw or "").strip().lower()
                            if not mk or not isinstance(entry, Mapping):
                                if strict:
                                    raise ValueError(f"Invalid syncedCatalog model entry '{mk_raw}'")
                                continue
                            fallback = default_models.get(mk)
                            state["syncedCatalog"]["models"][mk] = _sanitize_model_patch(
                                mk, entry, fallback=fallback, strict=strict
                            )

        raw_custom = parsed.get("customModels")
        if raw_custom is not None:
            if strict and not isinstance(raw_custom, Mapping):
                raise ValueError("customModels must be a JSON object")
            if isinstance(raw_custom, Mapping):
                for mk_raw, entry in raw_custom.items():
                    mk = str(mk_raw or "").strip().lower()
                    if not mk or not isinstance(entry, Mapping):
                        if strict:
                            raise ValueError(f"Invalid customModels entry '{mk_raw}'")
                        continue
                    cleaned = _sanitize_model_patch(mk, entry, strict=strict)
                    if mk in default_models:
                        if not _model_entry_matches(cleaned, default_models[mk]):
                            state["userOverrides"][mk] = cleaned
                    else:
                        state["customModels"][mk] = cleaned

        raw_overrides = parsed.get("userOverrides")
        if raw_overrides is not None:
            if strict and not isinstance(raw_overrides, Mapping):
                raise ValueError("userOverrides must be a JSON object")
            if isinstance(raw_overrides, Mapping):
                for mk_raw, entry in raw_overrides.items():
                    mk = str(mk_raw or "").strip().lower()
                    if not mk or not isinstance(entry, Mapping):
                        if strict:
                            raise ValueError(f"Invalid userOverrides entry '{mk_raw}'")
                        continue
                    fallback = (
                        state["syncedCatalog"]["models"].get(mk)
                        or default_models.get(mk)
                        or state["customModels"].get(mk)
                    )
                    cleaned = _sanitize_model_patch(mk, entry, fallback=fallback, strict=strict)
                    if mk in default_models or mk in state["syncedCatalog"]["models"]:
                        state["userOverrides"][mk] = cleaned
                        state["customModels"].pop(mk, None)
                    else:
                        state["customModels"][mk] = cleaned
    else:
        # Legacy v1 flat format: auto-unfreeze untouched built-in models while preserving diffs & custom models
        raw_models = parsed.get("models")
        if raw_models is not None:
            if strict and not isinstance(raw_models, Mapping):
                raise ValueError("models must be a JSON object")
            if isinstance(raw_models, Mapping):
                for mk_raw, entry in raw_models.items():
                    mk = str(mk_raw or "").strip().lower()
                    if not mk or not isinstance(entry, Mapping):
                        if strict:
                            raise ValueError(f"Invalid model entry '{mk_raw}'")
                        continue
                    if mk in default_models:
                        baseline = default_models[mk]
                        if strict:
                            cleaned = _sanitize_model_patch(mk, entry, fallback=baseline, strict=True)
                            if not _model_entry_matches(cleaned, baseline):
                                state["userOverrides"][mk] = cleaned
                        else:
                            if _model_entry_matches(entry, baseline):
                                continue
                            cleaned = _sanitize_model_patch(mk, entry, fallback=baseline, strict=False)
                            if not _model_entry_matches(cleaned, baseline):
                                state["userOverrides"][mk] = cleaned
                    else:
                        state["customModels"][mk] = _sanitize_model_patch(mk, entry, strict=strict)

    return state


def _materialize_effective_config(state: Mapping[str, Any]) -> dict[str, Any]:
    """Build effective runtime config + UI metadata from layered v2 state."""
    default_models = DEFAULT_PRICING_CONFIG["models"]
    default_channels = DEFAULT_PRICING_CONFIG["channelMultipliers"]

    channels = dict(default_channels)
    for ch, val in (state.get("channelMultipliers") or {}).items():
        channels[str(ch)] = safe_float(val, 1.0)

    models: dict[str, dict[str, Any]] = {}
    model_meta: dict[str, dict[str, Any]] = {}

    for mk, entry in default_models.items():
        models[mk] = copy.deepcopy(entry)
        tiers = copy.deepcopy(entry.get("tiers") or []) if isinstance(entry.get("tiers"), list) else []
        model_meta[mk] = {
            "origin": "builtin",
            "isBuiltin": True,
            "hasTiers": bool(tiers),
            "tiers": tiers,
            "sourceUrl": str(entry.get("sourceUrl") or ""),
            "syncedFrom": "",
            "defaultValues": {
                "provider": str(entry.get("provider") or "Other"),
                "input": safe_float(entry.get("input"), 0.0),
                "output": safe_float(entry.get("output"), 0.0),
                "cacheRead": safe_float(entry.get("cacheRead"), 0.0),
                "cacheWrite": safe_float(entry.get("cacheWrite"), 0.0),
                "note": str(entry.get("note") or ""),
            },
        }

    synced_block = state.get("syncedCatalog") or {}
    synced_source = str(synced_block.get("source") or "")
    synced_updated_at = str(synced_block.get("updatedAt") or "")
    synced_models = synced_block.get("models") or {}

    for mk, entry in synced_models.items():
        entry_source = str(entry.get("syncedFrom") or synced_source)
        if mk in models:
            merged = dict(models[mk])
            merged.update(copy.deepcopy(entry))
            if not entry.get("sourceUrl") and models[mk].get("sourceUrl"):
                merged["sourceUrl"] = models[mk]["sourceUrl"]
            if (
                any(not _float_eq(merged.get(f), default_models[mk].get(f)) for f in _RATE_FIELDS)
                or entry.get("clearTiers") is True
            ):
                merged.pop("tiers", None)
            merged.pop("clearTiers", None)
            merged.pop("syncedFrom", None)
            models[mk] = merged
            model_meta[mk]["origin"] = "synced"
            model_meta[mk]["syncedFrom"] = entry_source
            model_meta[mk]["sourceUrl"] = str(merged.get("sourceUrl") or "")
            model_meta[mk]["hasTiers"] = bool(isinstance(merged.get("tiers"), list) and merged.get("tiers"))
            if not model_meta[mk]["hasTiers"]:
                model_meta[mk]["tiers"] = []
        else:
            cleaned_model = copy.deepcopy(entry)
            cleaned_model.pop("clearTiers", None)
            cleaned_model.pop("syncedFrom", None)
            models[mk] = cleaned_model
            model_meta[mk] = {
                "origin": "synced",
                "isBuiltin": False,
                "hasTiers": False,
                "tiers": [],
                "sourceUrl": str(cleaned_model.get("sourceUrl") or ""),
                "syncedFrom": entry_source,
            }

    for mk, entry in (state.get("customModels") or {}).items():
        cleaned_model = copy.deepcopy(entry)
        cleaned_model.pop("clearTiers", None)
        cleaned_model.pop("syncedFrom", None)
        models[mk] = cleaned_model
        model_meta[mk] = {
            "origin": "custom",
            "isBuiltin": False,
            "hasTiers": False,
            "tiers": [],
            "sourceUrl": str(cleaned_model.get("sourceUrl") or ""),
            "syncedFrom": "",
        }

    for mk, entry in (state.get("userOverrides") or {}).items():
        if mk in models:
            merged = dict(models[mk])
            merged.update(copy.deepcopy(entry))
            if not entry.get("sourceUrl") and models[mk].get("sourceUrl"):
                merged["sourceUrl"] = models[mk]["sourceUrl"]
            if (
                mk in default_models
                and (
                    any(not _float_eq(merged.get(f), default_models[mk].get(f)) for f in _RATE_FIELDS)
                    or entry.get("clearTiers") is True
                )
            ):
                merged.pop("tiers", None)
            elif mk not in default_models:
                merged.pop("tiers", None)
            merged.pop("clearTiers", None)
            merged.pop("syncedFrom", None)
            models[mk] = merged
            model_meta[mk]["origin"] = "override"
            model_meta[mk]["sourceUrl"] = str(merged.get("sourceUrl") or "")
            model_meta[mk]["hasTiers"] = bool(isinstance(merged.get("tiers"), list) and merged.get("tiers"))
            if not model_meta[mk]["hasTiers"]:
                model_meta[mk]["tiers"] = []
        else:
            cleaned_model = copy.deepcopy(entry)
            cleaned_model.pop("clearTiers", None)
            cleaned_model.pop("syncedFrom", None)
            models[mk] = cleaned_model
            model_meta[mk] = {
                "origin": "custom",
                "isBuiltin": False,
                "hasTiers": False,
                "tiers": [],
                "sourceUrl": str(cleaned_model.get("sourceUrl") or ""),
                "syncedFrom": "",
            }

    return {
        "schemaVersion": _PRICING_SCHEMA_VERSION,
        "version": DEFAULT_PRICING_CONFIG["version"],
        "usdToCny": safe_float(state.get("usdToCny"), DEFAULT_PRICING_CONFIG["usdToCny"]),
        "defaultUsdToCny": DEFAULT_PRICING_CONFIG["usdToCny"],
        "fxMeta": copy.deepcopy(state.get("fxMeta") or _default_state()["fxMeta"]),
        "syncMeta": {
            "source": synced_source,
            "updatedAt": synced_updated_at,
            "modelCount": len(synced_models),
        },
        "builtinChannels": list(default_channels.keys()),
        "channelMultipliers": channels,
        "models": models,
        "modelMeta": model_meta,
    }


def _compile_parsed_tiers(models: Mapping[str, Any]) -> dict[str, tuple[tuple[float, dict[str, Any]], ...]]:
    """Pre-parse and sort tiered pricing dates once on config load/materialization."""
    compiled: dict[str, tuple[tuple[float, dict[str, Any]], ...]] = {}
    for mk, entry in models.items():
        if not isinstance(entry, Mapping):
            continue
        tiers = entry.get("tiers")
        if not isinstance(tiers, list) or not tiers:
            continue
        parsed: list[tuple[float, dict[str, Any]]] = []
        for tier in tiers:
            if not isinstance(tier, Mapping):
                continue
            eff = _parse_iso_ms(tier.get("effectiveFrom"))
            if eff is not None:
                parsed.append((eff, dict(tier)))
        if parsed:
            parsed.sort(key=lambda item: item[0])
            compiled[mk] = tuple(parsed)
    return compiled


class PricingEngine:
    def __init__(self, data_dir: str | Path) -> None:
        self.file_path = Path(data_dir) / "pricing.json"
        self._lock = threading.RLock()
        self._mtime_ns: int = -1
        self._write_gen: int = 0
        self._corrupt_on_disk: bool = False
        self._state: dict[str, Any] = self._load_state()
        self.config: dict[str, Any] = _materialize_effective_config(self._state)
        self._parsed_tiers: dict[str, tuple[tuple[float, dict[str, Any]], ...]] = _compile_parsed_tiers(
            self.config.get("models") or {}
        )

    def _backup_corrupt_file_locked(self) -> Optional[Path]:
        if not self._corrupt_on_disk or not self.file_path.is_file():
            return None
        ts = int(time.time())
        bak_path = self.file_path.parent / f"{self.file_path.name}.corrupt.{ts}.bak"
        if bak_path.exists():
            bak_path = self.file_path.parent / f"{self.file_path.name}.corrupt.{ts}.{uuid.uuid4().hex[:6]}.bak"
        try:
            shutil.copy2(self.file_path, bak_path)
            logger.warning("Backed up corrupt %s to %s before overwrite", self.file_path, bak_path)
            return bak_path
        except OSError as exc:
            logger.warning("Failed to back up corrupt %s: %s", self.file_path, exc)
            return None

    def _atomic_write_state(self, state: dict[str, Any]) -> None:
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        if self._corrupt_on_disk:
            self._backup_corrupt_file_locked()
        tmp_path = self.file_path.parent / f".pricing.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp"
        try:
            tmp_path.write_text(json.dumps(state, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            os.replace(tmp_path, self.file_path)
            self._mtime_ns = self.file_path.stat().st_mtime_ns
            self._corrupt_on_disk = False
        finally:
            if tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass

    def _load_state(self) -> dict[str, Any]:
        state = _default_state()
        try:
            if self.file_path.is_file():
                st = self.file_path.stat()
                try:
                    parsed = json.loads(self.file_path.read_text(encoding="utf-8"))
                except (OSError, ValueError) as exc:
                    self._corrupt_on_disk = True
                    logger.warning("Corrupt pricing file %s (preserving on disk until overwrite): %s", self.file_path, exc)
                    return state
                if not isinstance(parsed, Mapping):
                    self._corrupt_on_disk = True
                    logger.warning("Invalid root JSON type in %s (expected object)", self.file_path)
                    return state
                self._mtime_ns = st.st_mtime_ns
                self._corrupt_on_disk = False
                state = _parse_state_from_dict(parsed, strict=False)
            else:
                self._corrupt_on_disk = False
                self._atomic_write_state(state)
        except OSError as exc:
            logger.warning("Failed to read/initialize %s: %s", self.file_path, exc)
        return state

    def _reload_if_changed(self) -> None:
        with self._lock:
            try:
                if self.file_path.is_file():
                    mtime_ns = self.file_path.stat().st_mtime_ns
                    if mtime_ns != self._mtime_ns:
                        self._state = self._load_state()
                        self.config = _materialize_effective_config(self._state)
                        self._parsed_tiers = _compile_parsed_tiers(self.config.get("models") or {})
                        self._write_gen += 1
                elif self._mtime_ns != -1:
                    self._mtime_ns = -1
                    self._state = _default_state()
                    self.config = _materialize_effective_config(self._state)
                    self._parsed_tiers = _compile_parsed_tiers(self.config.get("models") or {})
                    self._write_gen += 1
            except OSError:
                pass

    def get_version(self) -> tuple[int, int]:
        """Fast lock-protected version token ``(mtime_ns, write_gen)`` without copying config."""
        with self._lock:
            self._reload_if_changed()
            return (int(self._mtime_ns), int(self._write_gen))

    def get_fx_rate(self) -> float:
        """Return active USD->CNY rate without deep-copying the pricing catalog."""
        with self._lock:
            self._reload_if_changed()
            return safe_float(self.config.get("usdToCny"), DEFAULT_PRICING_CONFIG["usdToCny"])

    def get_readonly_snapshot(self) -> tuple[tuple[int, int], Mapping[str, Any]]:
        """Return ``(version_token, read_only_config_ref)`` atomically replaced on writes (zero deepcopy)."""
        with self._lock:
            self._reload_if_changed()
            return (int(self._mtime_ns), int(self._write_gen)), self.config

    def get_config(self) -> dict[str, Any]:
        with self._lock:
            self._reload_if_changed()
            return copy.deepcopy(self.config)

    def get_persisted_state(self) -> dict[str, Any]:
        """Return a deep copy of the layered v2 persisted state (portable export)."""
        with self._lock:
            self._reload_if_changed()
            return copy.deepcopy(self._state)

    def get_state_snapshot(self) -> tuple[int, dict[str, Any]]:
        """Thread-safe snapshot of (mtime_ns, deep-copied config) for legacy callers."""
        with self._lock:
            self._reload_if_changed()
            return int(self._mtime_ns), copy.deepcopy(self.config)

    def update_config(self, patch: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        if patch is not None and not isinstance(patch, Mapping):
            raise ValueError("Pricing payload must be a JSON object")
        patch_map = patch or {}
        default_models = DEFAULT_PRICING_CONFIG["models"]
        default_channels = DEFAULT_PRICING_CONFIG["channelMultipliers"]

        with self._lock:
            self._reload_if_changed()

            if patch_map.get("importPayload") is not None:
                raw_imp = patch_map["importPayload"]
                if not isinstance(raw_imp, Mapping):
                    raise ValueError("importPayload must be a JSON object")
                next_state = _parse_state_from_dict(raw_imp, strict=True)
            elif patch_map.get("resetAll") is True:
                next_state = _default_state()
            else:
                next_state = copy.deepcopy(self._state)

            if patch_map.get("resetFx") is True:
                next_state["usdToCny"] = DEFAULT_PRICING_CONFIG["usdToCny"]
                next_state["fxMeta"] = {"source": "builtin", "updatedAt": "", "manual": False}

            if "usdToCny" in patch_map and patch_map["usdToCny"] is not None:
                next_fx = _parse_strict_rate(
                    patch_map["usdToCny"], "usdToCny", allow_zero=False, max_val=1000.0
                )
                prev_fx = safe_float(next_state.get("usdToCny"), DEFAULT_PRICING_CONFIG["usdToCny"])
                next_state["usdToCny"] = next_fx
                if isinstance(patch_map.get("fxMeta"), Mapping):
                    next_state["fxMeta"] = _normalize_fx_meta(patch_map["fxMeta"], next_fx)
                elif not _float_eq(next_fx, prev_fx, tol=1e-6):
                    if _float_eq(next_fx, DEFAULT_PRICING_CONFIG["usdToCny"], tol=1e-6):
                        next_state["fxMeta"] = {"source": "builtin", "updatedAt": "", "manual": False}
                    else:
                        next_state["fxMeta"] = {"source": "manual", "updatedAt": _iso_now(), "manual": True}

            if patch_map.get("resetChannels") is True:
                next_state["channelMultipliers"] = {}

            if "deleteChannels" in patch_map and patch_map["deleteChannels"] is not None:
                del_chs = patch_map["deleteChannels"]
                if not isinstance(del_chs, list):
                    raise ValueError("deleteChannels must be a list of channel names")
                for ch in del_chs:
                    ch_key = str(ch or "").strip().lower()
                    if ch_key:
                        next_state["channelMultipliers"].pop(ch_key, None)

            if "channelMultipliers" in patch_map and patch_map["channelMultipliers"] is not None:
                cm = patch_map["channelMultipliers"]
                if not isinstance(cm, Mapping):
                    raise ValueError("channelMultipliers must be a JSON object")
                for ch, val in cm.items():
                    ch_key = str(ch or "").strip().lower()
                    if not ch_key:
                        raise ValueError("channelMultipliers keys must be non-empty")
                    num = _parse_strict_rate(
                        val, f"channelMultipliers.{ch_key}", allow_zero=True, max_val=100.0
                    )
                    if ch_key in default_channels and _float_eq(num, default_channels[ch_key]):
                        next_state["channelMultipliers"].pop(ch_key, None)
                    else:
                        next_state["channelMultipliers"][ch_key] = num

            if "resetModels" in patch_map and patch_map["resetModels"] is not None:
                rst_models = patch_map["resetModels"]
                if not isinstance(rst_models, list):
                    raise ValueError("resetModels must be a list of model keys")
                for raw_mk in rst_models:
                    mk = str(raw_mk or "").strip().lower()
                    if not mk:
                        continue
                    next_state["userOverrides"].pop(mk, None)
                    if mk in default_models:
                        next_state["syncedCatalog"]["models"].pop(mk, None)

            if "deleteModels" in patch_map and patch_map["deleteModels"] is not None:
                del_models = patch_map["deleteModels"]
                if not isinstance(del_models, list):
                    raise ValueError("deleteModels must be a list of model keys")
                for raw_mk in del_models:
                    mk = str(raw_mk or "").strip().lower()
                    if not mk:
                        continue
                    if mk in default_models:
                        raise ValueError(f"Cannot delete built-in model '{mk}'; use resetModels instead")
                    next_state["customModels"].pop(mk, None)
                    next_state["userOverrides"].pop(mk, None)
                    next_state["syncedCatalog"]["models"].pop(mk, None)

            if "models" in patch_map and patch_map["models"] is not None:
                models = patch_map["models"]
                if not isinstance(models, Mapping):
                    raise ValueError("models must be a JSON object")
                synced_models = next_state["syncedCatalog"]["models"]
                for model_key, entry in models.items():
                    mk = str(model_key or "").strip().lower()
                    if not mk:
                        raise ValueError("Model key must be non-empty")
                    if not isinstance(entry, Mapping):
                        raise ValueError(f"Model entry '{mk}' must be a JSON object")

                    is_builtin = mk in default_models
                    is_synced = mk in synced_models
                    baseline = (
                        synced_models[mk]
                        if is_synced
                        else (default_models[mk] if is_builtin else next_state["customModels"].get(mk))
                    )
                    existing_override = next_state["userOverrides"].get(mk)
                    fallback = existing_override if existing_override is not None else baseline
                    cleaned = _sanitize_model_patch(mk, entry, fallback=fallback, strict=True)

                    if is_builtin or is_synced:
                        baseline_has_tiers = bool(
                            baseline is not None and isinstance(baseline.get("tiers"), list) and baseline.get("tiers")
                        )
                        any_rate_in_entry = any(
                            field in entry and entry[field] is not None for field in _RATE_FIELDS
                        )
                        explicit_clear_tiers = baseline_has_tiers and (
                            entry.get("clearTiers") is True
                            or (bool(cleaned.get("clearTiers")) and not any_rate_in_entry and entry.get("clearTiers") is not False)
                        )
                        # Avoid freezing untouched entries when legacy clients send full catalog
                        if (
                            baseline is not None
                            and _model_entry_matches(cleaned, baseline)
                            and not explicit_clear_tiers
                        ):
                            next_state["userOverrides"].pop(mk, None)
                            continue
                        next_state["userOverrides"][mk] = cleaned
                    else:
                        next_state["customModels"][mk] = cleaned

            self._atomic_write_state(next_state)
            self._state = next_state
            self.config = _materialize_effective_config(next_state)
            self._parsed_tiers = _compile_parsed_tiers(self.config.get("models") or {})
            self._write_gen += 1
            return copy.deepcopy(self.config)

    def apply_synced_catalog(
        self,
        *,
        source: str,
        updated_at: str,
        models: Mapping[str, Mapping[str, Any]],
        overwrite_locked: bool = False,
    ) -> dict[str, Any]:
        """Atomically merge selected synced catalog entries without clobbering userOverrides/customModels."""
        if not isinstance(models, Mapping):
            raise ValueError("Synced models must be a JSON object")
        default_models = DEFAULT_PRICING_CONFIG["models"]

        with self._lock:
            self._reload_if_changed()
            next_state = copy.deepcopy(self._state)
            synced_map = next_state["syncedCatalog"]["models"]
            applied = 0
            skipped_locked = 0

            for raw_mk, entry in models.items():
                mk = str(raw_mk or "").strip().lower()
                if not mk or not isinstance(entry, Mapping):
                    continue
                is_locked = mk in next_state["userOverrides"] or mk in next_state["customModels"]
                if is_locked and not overwrite_locked:
                    skipped_locked += 1
                    continue
                if is_locked and overwrite_locked:
                    next_state["userOverrides"].pop(mk, None)
                    next_state["customModels"].pop(mk, None)
                fallback = default_models.get(mk) or synced_map.get(mk)
                cleaned = _sanitize_model_patch(mk, entry, fallback=fallback, strict=True)
                clean_src = str(source or "").strip()
                if clean_src:
                    cleaned["syncedFrom"] = clean_src
                synced_map[mk] = cleaned
                applied += 1

            if applied > 0:
                next_state["syncedCatalog"]["source"] = str(source or "").strip()
                next_state["syncedCatalog"]["updatedAt"] = str(updated_at or _iso_now()).strip()

            self._atomic_write_state(next_state)
            self._state = next_state
            self.config = _materialize_effective_config(next_state)
            self._parsed_tiers = _compile_parsed_tiers(self.config.get("models") or {})
            self._write_gen += 1
            return {
                "applied": applied,
                "skippedLocked": skipped_locked,
                "config": copy.deepcopy(self.config),
            }

    def resolve_rate(
        self,
        raw_model: Any,
        ts_ms: Optional[float] = None,
        billing_provider: str = "",
        billing_base_url: str = "",
        *,
        vendor: str = "",
        actual_cost_usd: float = 0.0,
        skip_reload: bool = False,
    ) -> dict[str, Any]:
        with self._lock:
            if not skip_reload:
                self._reload_if_changed()
            cfg = self.config
            models_catalog = cfg.get("models") or {}
            matched_key, entry = _lookup_catalog_key(raw_model, models_catalog)

            resolved_vendor = (
                str(vendor).strip().upper()
                if vendor
                else resolve_vendor(
                    raw_model,
                    billing_provider,
                    billing_base_url,
                    models_catalog,
                    actual_cost_usd=actual_cost_usd,
                )
            )
            if resolved_vendor == "LOCAL" and safe_float(actual_cost_usd, 0.0) <= 0.0:
                return {
                    "canonical": matched_key,
                    "matched": True,
                    "isLocal": True,
                    "provider": "LOCAL",
                    "input": 0.0,
                    "output": 0.0,
                    "cacheRead": 0.0,
                    "cacheWrite": 0.0,
                    "multiplier": 0.0,
                }

            if not entry:
                return {
                    "canonical": matched_key,
                    "matched": False,
                    "isLocal": False,
                    "input": 0.0,
                    "output": 0.0,
                    "cacheRead": 0.0,
                    "cacheWrite": 0.0,
                    "multiplier": 1.0,
                }

            inp_default = safe_float(entry.get("input"), 0.0)
            rate = {
                "input": inp_default,
                "output": safe_float(entry.get("output"), 0.0),
                "cacheRead": safe_float(entry.get("cacheRead"), inp_default * 0.1)
                if entry.get("cacheRead") is not None
                else inp_default * 0.1,
                "cacheWrite": safe_float(entry.get("cacheWrite"), inp_default)
                if entry.get("cacheWrite") is not None
                else inp_default,
            }

            effective_ts = ts_ms if ts_ms else time.time() * 1000.0
            parsed_tiers = self._parsed_tiers.get(matched_key)
            if parsed_tiers and effective_ts:
                for eff, tier in parsed_tiers:
                    if effective_ts >= eff:
                        rate = {
                            "input": safe_float(tier.get("input"), rate["input"])
                            if tier.get("input") is not None
                            else rate["input"],
                            "output": safe_float(tier.get("output"), rate["output"])
                            if tier.get("output") is not None
                            else rate["output"],
                            "cacheRead": safe_float(tier.get("cacheRead"), rate["cacheRead"])
                            if tier.get("cacheRead") is not None
                            else rate["cacheRead"],
                            "cacheWrite": safe_float(tier.get("cacheWrite"), rate["cacheWrite"])
                            if tier.get("cacheWrite") is not None
                            else rate["cacheWrite"],
                        }

            ch_key = str(billing_provider or "official").strip().lower()
            cm = cfg.get("channelMultipliers") or {}
            mult = safe_float(cm.get(ch_key), 1.0) if ch_key in cm else 1.0

            return {
                "canonical": matched_key,
                "matched": True,
                "isLocal": False,
                "provider": entry.get("provider") or "Other",
                "input": rate["input"],
                "output": rate["output"],
                "cacheRead": rate["cacheRead"],
                "cacheWrite": rate["cacheWrite"],
                "multiplier": mult,
            }

    def calculate_cost(
        self,
        *,
        model: Any,
        ts: Optional[float] = None,
        billing_provider: str = "",
        billing_base_url: str = "",
        vendor: str = "",
        actual_cost_usd: float = 0.0,
        input_tokens: int = 0,
        output_tokens: int = 0,
        cache_read_tokens: int = 0,
        cache_write_tokens: int = 0,
        reasoning_tokens: int = 0,
        fallback_total_tokens: int = 0,
        skip_reload: bool = False,
    ) -> dict[str, Any]:
        """Compute token cost using Hermes's canonical 4-bucket contract.

        Hermes stores ``input_tokens`` (uncached input), ``output_tokens``
        (total completion tokens, which already includes ``reasoning_tokens``
        as an informational subset), ``cache_read_tokens``, and
        ``cache_write_tokens`` as disjoint buckets. ``reasoning_tokens`` is
        never added on top of ``output_tokens`` during billing.
        """
        r = self.resolve_rate(
            model,
            ts,
            billing_provider,
            billing_base_url,
            vendor=vendor,
            actual_cost_usd=actual_cost_usd,
            skip_reload=skip_reload,
        )
        if r.get("isLocal"):
            return {
                "canonicalModel": r["canonical"],
                "matched": True,
                "isLocal": True,
                "costUsd": 0.0,
                "cacheSavingsUsd": 0.0,
            }
        if not r["matched"]:
            return {
                "canonicalModel": r["canonical"],
                "matched": False,
                "isLocal": False,
                "costUsd": 0.0,
                "cacheSavingsUsd": 0.0,
            }

        inp = max(0.0, safe_float(input_tokens, 0.0))
        outp = max(0.0, safe_float(output_tokens, 0.0))
        cr = max(0.0, safe_float(cache_read_tokens, 0.0))
        cw = max(0.0, safe_float(cache_write_tokens, 0.0))
        fb = max(0.0, safe_float(fallback_total_tokens, 0.0))

        if inp == 0 and outp == 0 and cr == 0 and cw == 0 and fb > 0:
            inp = round(fb * 0.8)
            outp = max(0.0, fb - inp)

        raw_cost = (
            inp * r["input"]
            + outp * r["output"]
            + cr * r["cacheRead"]
            + cw * r["cacheWrite"]
        ) / 1_000_000.0
        cost_usd = round(raw_cost * r["multiplier"], 6)

        savings_raw = (cr * max(0.0, r["input"] - r["cacheRead"])) / 1_000_000.0 if cr > 0 else 0.0
        cache_savings_usd = round(savings_raw * r["multiplier"], 6)

        return {
            "canonicalModel": r["canonical"],
            "matched": True,
            "isLocal": False,
            "costUsd": cost_usd,
            "cacheSavingsUsd": cache_savings_usd,
        }
