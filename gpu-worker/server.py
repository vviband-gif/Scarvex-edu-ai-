"""
SCARVEX Microsoft TRELLIS GPU Worker (Deployment-Ready FastAPI Service)

Official Repository: https://github.com/microsoft/TRELLIS
Hardware Required: Linux host, NVIDIA GPU >= 16 GB VRAM (24 GB+ recommended for
                   TRELLIS-text-xlarge or keeping both pipelines warm), CUDA 11.8/12.2,
                   Python 3.10+.

IMPORTANT:
- This worker NEVER generates fake 3D models or simulated progress.
- If CUDA or the TRELLIS pipeline is unavailable, /health reports ready=false and
  /v1/generate returns HTTP 503 honestly.
- Always run behind HTTPS (Caddy, Nginx, Cloudflare Tunnel, or platform TLS) and set
  TRELLIS_WORKER_API_KEY so the worker cannot be abused anonymously.
"""

from __future__ import annotations

import base64
import contextlib
import hmac
import inspect
import io
import os
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, Literal, Optional

# Apply CUDA/TRELLIS performance env defaults BEFORE importing torch or trellis.
os.environ.setdefault("SPCONV_ALGO", "native")
os.environ.setdefault("ATTN_BACKEND", "flash-attn")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

try:
    import torch
except ImportError:  # pragma: no cover - CPU dev environment
    torch = None  # type: ignore

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None  # type: ignore

SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{4,128}$")
ALLOWED_FORMATS = {"glb", "obj", "ply"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024
OUTPUT_DIR = Path(os.environ.get("TRELLIS_OUTPUT_DIR", "/tmp/trellis_outputs")).resolve()
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

_worker_raw = os.environ.get("TRELLIS_WORKER", "").strip()
WORKER_API_KEY = (
    os.environ.get("TRELLIS_WORKER_API_KEY", "").strip()
    or (_worker_raw if _worker_raw and not _worker_raw.lower().startswith(("http://", "https://")) else "")
)
DEFAULT_MODEL_ID = (
    os.environ.get("TRELLIS_DEFAULT_MODEL", "").strip()
    or os.environ.get("TRELLIS_DEFAULT_CHECKPOINT", "").strip()
    or "TRELLIS-image-large"
)
DEFAULT_IMAGE_CKPT = os.environ.get("TRELLIS_IMAGE_CHECKPOINT", "microsoft/TRELLIS-image-large").strip()
DEFAULT_TEXT_CKPT = os.environ.get("TRELLIS_TEXT_CHECKPOINT", "microsoft/TRELLIS-text-base").strip()
KEEP_WARM_ENV = os.environ.get("TRELLIS_KEEP_WARM", "").strip().lower()
PREWARM_ON_STARTUP = os.environ.get("TRELLIS_PREWARM", "").strip().lower() in {"1", "true", "yes"}
KEEP_WARM_MIN_VRAM_GB = float(os.environ.get("TRELLIS_KEEP_WARM_MIN_VRAM_GB", "24"))

app = FastAPI(title="SCARVEX Microsoft TRELLIS GPU Worker", version="1.1.0")

_jobs_lock = threading.Lock()
_jobs: Dict[str, Dict[str, Any]] = {}
_image_pipeline: Any = None
_image_repo: Optional[str] = None
_text_pipeline: Any = None
_text_repo: Optional[str] = None
_pipeline_lock = threading.Lock()
_cuda_tuned = False


def _configure_cuda_fast_path() -> None:
    """Enable TF32, cuDNN autotuning, and high-precision matmul once on CUDA GPUs."""
    global _cuda_tuned
    if _cuda_tuned or torch is None or not torch.cuda.is_available():
        return
    try:
        torch.backends.cuda.matmul.allow_tf32 = True
        torch.backends.cudnn.allow_tf32 = True
        torch.backends.cudnn.benchmark = True
        if hasattr(torch, "set_float32_matmul_precision"):
            torch.set_float32_matmul_precision("high")
    except Exception:
        pass
    _cuda_tuned = True


def _get_autocast_context() -> Any:
    """Use BF16 autocast on Ampere+ GPUs (FP16 fallback) for maximum throughput."""
    if torch is None or not torch.cuda.is_available():
        return contextlib.nullcontext()
    dtype = torch.bfloat16 if getattr(torch.cuda, "is_bf16_supported", lambda: False)() else torch.float16
    return torch.autocast(device_type="cuda", dtype=dtype)


def _should_keep_both_warm() -> bool:
    if KEEP_WARM_ENV in {"1", "true", "yes"}:
        return True
    if KEEP_WARM_ENV in {"0", "false", "no"}:
        return False
    gpu = detect_gpu()
    return bool(gpu.get("available") and float(gpu.get("vramTotalGb") or 0) >= KEEP_WARM_MIN_VRAM_GB)


class GenerationSettings(BaseModel):
    checkpoint: str = Field(default="TRELLIS-image-large")
    output_format: Literal["glb", "obj", "ply"] = "glb"
    seed: int = Field(default=42, ge=0, le=2_147_483_647)
    sparse_steps: int = Field(default=6, ge=4, le=50)
    sparse_guidance: float = Field(default=6.5, ge=1.0, le=20.0)
    slat_steps: int = Field(default=6, ge=4, le=50)
    slat_guidance: float = Field(default=3.0, ge=1.0, le=20.0)
    simplify_ratio: float = Field(default=0.90, ge=0.5, le=0.99)
    texture_resolution: Literal[512, 1024, 2048] = 512
    preprocess_remove_bg: bool = True


class GenerateRequest(BaseModel):
    owner_id: str = Field(..., min_length=1, max_length=128)
    mode: Literal["text_to_3d", "image_to_3d"]
    prompt: str = Field(default="", max_length=800)
    negative_prompt: str = Field(default="", max_length=400)
    image_base64: Optional[str] = None
    image_mime_type: Optional[str] = None
    context_module: str = Field(default="edu_ai", max_length=32)
    project_title: str = Field(default="", max_length=120)
    settings: GenerationSettings = Field(default_factory=GenerationSettings)


def verify_worker_token(authorization: Optional[str] = Header(default=None)) -> None:
    if not WORKER_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Worker TRELLIS_WORKER_API_KEY is not configured.",
        )
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token.")
    provided = authorization.split(" ", 1)[1].strip()
    if not provided or not hmac.compare_digest(provided.encode("utf-8"), WORKER_API_KEY.encode("utf-8")):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid worker token.")


def detect_gpu() -> Dict[str, Any]:
    if torch is None or not torch.cuda.is_available():
        return {"available": False}
    props = torch.cuda.get_device_properties(0)
    free_bytes, total_bytes = torch.cuda.mem_get_info(0)
    return {
        "available": True,
        "deviceName": props.name,
        "vramTotalGb": round(total_bytes / (1024 ** 3), 2),
        "vramFreeGb": round(free_bytes / (1024 ** 3), 2),
        "cudaVersion": str(torch.version.cuda or ""),
    }


def trellis_installed() -> bool:
    try:
        import trellis.pipelines  # noqa: F401
        return True
    except Exception:
        return False


def get_pipeline(mode: str, checkpoint_id: str) -> Any:
    global _image_pipeline, _image_repo, _text_pipeline, _text_repo
    _configure_cuda_fast_path()

    with _pipeline_lock:
        from trellis.pipelines import TrellisImageTo3DPipeline, TrellisTextTo3DPipeline  # type: ignore

        hf_map = {
            "TRELLIS-image-large": "microsoft/TRELLIS-image-large",
            "TRELLIS-text-xlarge": "microsoft/TRELLIS-text-xlarge",
            "TRELLIS-text-large": "microsoft/TRELLIS-text-large",
            "TRELLIS-text-base": "microsoft/TRELLIS-text-base",
        }
        repo = hf_map.get(checkpoint_id, DEFAULT_IMAGE_CKPT if mode == "image_to_3d" else DEFAULT_TEXT_CKPT)
        keep_both = _should_keep_both_warm()

        if mode == "image_to_3d":
            if not keep_both and _text_pipeline is not None:
                try:
                    _text_pipeline.cpu()
                except Exception:
                    pass
                torch.cuda.empty_cache()

            if _image_pipeline is None or _image_repo != repo:
                _image_pipeline = None
                pipe = TrellisImageTo3DPipeline.from_pretrained(repo)
                pipe.cuda()
                _image_pipeline = pipe
                _image_repo = repo
            else:
                _image_pipeline.cuda()
            return _image_pipeline

        if not keep_both and _image_pipeline is not None:
            try:
                _image_pipeline.cpu()
            except Exception:
                pass
            torch.cuda.empty_cache()

        if _text_pipeline is None or _text_repo != repo:
            _text_pipeline = None
            pipe = TrellisTextTo3DPipeline.from_pretrained(repo)
            pipe.cuda()
            _text_pipeline = pipe
            _text_repo = repo
        else:
            _text_pipeline.cuda()
        return _text_pipeline


def _export_glb_fast(postprocessing_utils: Any, outputs: Any, simplify: float, texture_size: int) -> Any:
    """Invoke postprocessing_utils.to_glb with fast optional kwargs when supported."""
    kwargs: Dict[str, Any] = {
        "simplify": simplify,
        "texture_size": texture_size,
    }
    try:
        sig = inspect.signature(postprocessing_utils.to_glb)
        if "fill_holes" in sig.parameters and texture_size <= 512:
            kwargs["fill_holes"] = False
    except (TypeError, ValueError):
        pass
    return postprocessing_utils.to_glb(
        outputs["gaussian"][0],
        outputs["mesh"][0],
        **kwargs,
    )


def _run_trellis_job(job_id: str, req: GenerateRequest) -> None:
    started_at = time.perf_counter()
    try:
        with _jobs_lock:
            _jobs[job_id]["status"] = "processing"
            _jobs[job_id]["message"] = f"Loading Microsoft TRELLIS ({req.settings.checkpoint})..."
            _jobs[job_id]["progress_percent"] = 10

        from trellis.utils import postprocessing_utils  # type: ignore

        pipe = get_pipeline(req.mode, req.settings.checkpoint)

        with _jobs_lock:
            _jobs[job_id]["message"] = "Running fast CUDA sparse structure & SLAT inference..."
            _jobs[job_id]["progress_percent"] = 35

        sparse_params = {
            "steps": req.settings.sparse_steps,
            "cfg_strength": req.settings.sparse_guidance,
        }
        slat_params = {
            "steps": req.settings.slat_steps,
            "cfg_strength": req.settings.slat_guidance,
        }

        infer_ctx = torch.inference_mode() if torch is not None else contextlib.nullcontext()
        with infer_ctx, _get_autocast_context():
            if req.mode == "image_to_3d":
                if not req.image_base64 or Image is None:
                    raise RuntimeError("Valid image payload and Pillow are required for Image-to-3D.")
                raw_bytes = base64.b64decode(req.image_base64, validate=True)
                if len(raw_bytes) > MAX_IMAGE_BYTES:
                    raise RuntimeError("Image exceeds 10 MB limit.")
                img = Image.open(io.BytesIO(raw_bytes)).convert("RGBA")
                outputs = pipe.run(
                    img,
                    seed=req.settings.seed,
                    preprocess_image=req.settings.preprocess_remove_bg,
                    sparse_structure_sampler_params=sparse_params,
                    slat_sampler_params=slat_params,
                )
            else:
                if not req.prompt.strip():
                    raise RuntimeError("Text prompt is required for Text-to-3D.")
                outputs = pipe.run(
                    req.prompt.strip(),
                    seed=req.settings.seed,
                    sparse_structure_sampler_params=sparse_params,
                    slat_sampler_params=slat_params,
                )

        with _jobs_lock:
            _jobs[job_id]["message"] = "Extracting optimized 3D mesh..."
            _jobs[job_id]["progress_percent"] = 80

        out_format = req.settings.output_format
        out_path = (OUTPUT_DIR / f"{job_id}.{out_format}").resolve()
        if OUTPUT_DIR not in out_path.parents:
            raise RuntimeError("Invalid output destination.")

        if out_format == "glb":
            glb = _export_glb_fast(
                postprocessing_utils,
                outputs,
                simplify=req.settings.simplify_ratio,
                texture_size=req.settings.texture_resolution,
            )
            glb.export(str(out_path))
        elif out_format == "ply":
            outputs["gaussian"][0].save_ply(str(out_path))
        else:
            mesh = _export_glb_fast(
                postprocessing_utils,
                outputs,
                simplify=req.settings.simplify_ratio,
                texture_size=req.settings.texture_resolution,
            )
            mesh.export(str(out_path), file_type="obj")

        if not out_path.exists() or out_path.stat().st_size == 0:
            raise RuntimeError("Output mesh file was empty after export.")

        elapsed = round(time.perf_counter() - started_at, 2)
        with _jobs_lock:
            _jobs[job_id]["status"] = "succeeded"
            _jobs[job_id]["progress_percent"] = 100
            _jobs[job_id]["has_output"] = True
            _jobs[job_id]["elapsed_sec"] = elapsed
            _jobs[job_id]["message"] = f"3D mesh generation complete in {elapsed}s."
            _jobs[job_id]["updated_at"] = time.time()
    except Exception as exc:
        elapsed = round(time.perf_counter() - started_at, 2)
        with _jobs_lock:
            _jobs[job_id]["status"] = "failed"
            _jobs[job_id]["has_output"] = False
            _jobs[job_id]["elapsed_sec"] = elapsed
            _jobs[job_id]["error"] = str(exc)[:300]
            _jobs[job_id]["message"] = "TRELLIS generation failed on GPU worker."
            _jobs[job_id]["updated_at"] = time.time()


def _prewarm_worker() -> None:
    """Optionally pre-load the default pipeline on startup so the first job is instant."""
    if not PREWARM_ON_STARTUP:
        return
    if not detect_gpu().get("available") or not trellis_installed():
        return
    try:
        mode = "text_to_3d" if "text" in DEFAULT_MODEL_ID.lower() else "image_to_3d"
        get_pipeline(mode, DEFAULT_MODEL_ID)
    except Exception:
        pass


@app.on_event("startup")
def on_startup() -> None:
    if PREWARM_ON_STARTUP:
        threading.Thread(target=_prewarm_worker, daemon=True).start()


@app.get("/health")
def health() -> Dict[str, Any]:
    gpu = detect_gpu()
    installed = trellis_installed()
    ready = bool(gpu.get("available") and installed and WORKER_API_KEY)
    return {
        "status": "ready" if ready else "gpu_unavailable",
        "ready": ready,
        "provider": "microsoft-trellis",
        "trellis_installed": installed,
        "auth_configured": bool(WORKER_API_KEY),
        "gpu": gpu,
        "loaded_checkpoint": DEFAULT_MODEL_ID,
        "keep_warm": _should_keep_both_warm(),
        "attn_backend": os.environ.get("ATTN_BACKEND", "default"),
        "spconv_algo": os.environ.get("SPCONV_ALGO", "native"),
    }


@app.post("/v1/generate", status_code=202, dependencies=[Depends(verify_worker_token)])
def generate(req: GenerateRequest) -> Dict[str, Any]:
    gpu = detect_gpu()
    if not gpu.get("available") or not trellis_installed():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CUDA GPU or Microsoft TRELLIS package is not available on this worker.",
        )

    job_id = f"tr_{uuid.uuid4().hex[:16]}"
    now = time.time()
    total_steps = req.settings.sparse_steps + req.settings.slat_steps
    estimated_sec = max(8, round(total_steps * 1.4))

    with _jobs_lock:
        _jobs[job_id] = {
            "job_id": job_id,
            "owner_id": req.owner_id,
            "status": "queued",
            "message": "Queued on Microsoft TRELLIS GPU worker.",
            "progress_percent": 0,
            "output_format": req.settings.output_format,
            "has_output": False,
            "elapsed_sec": None,
            "error": None,
            "created_at": now,
            "updated_at": now,
        }

    thread = threading.Thread(target=_run_trellis_job, args=(job_id, req), daemon=True)
    thread.start()

    return {
        "job_id": job_id,
        "status": "queued",
        "message": "Queued on Microsoft TRELLIS GPU worker.",
        "estimated_sec": estimated_sec,
    }


@app.get("/v1/jobs/{job_id}", dependencies=[Depends(verify_worker_token)])
def get_job(job_id: str) -> Dict[str, Any]:
    if not SAFE_ID_RE.match(job_id):
        raise HTTPException(status_code=400, detail="Invalid job identifier.")
    with _jobs_lock:
        job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return {
        "job_id": job["job_id"],
        "owner_id": job["owner_id"],
        "status": job["status"],
        "message": job["message"],
        "progress_percent": job["progress_percent"],
        "output_format": job["output_format"],
        "has_output": job["has_output"],
        "elapsed_sec": job.get("elapsed_sec"),
        "error": job["error"],
    }


@app.get("/v1/outputs/{filename}", dependencies=[Depends(verify_worker_token)])
def download_output(filename: str) -> FileResponse:
    match = re.match(r"^([a-zA-Z0-9_-]{4,128})\.(glb|obj|ply)$", filename)
    if not match:
        raise HTTPException(status_code=400, detail="Invalid output filename.")
    _, ext = match.groups()
    if ext not in ALLOWED_FORMATS:
        raise HTTPException(status_code=400, detail="Unsupported output format.")
    target = (OUTPUT_DIR / filename).resolve()
    if OUTPUT_DIR not in target.parents or not target.exists():
        raise HTTPException(status_code=404, detail="Output file not found.")
    media_map = {
        "glb": "model/gltf-binary",
        "obj": "text/plain; charset=utf-8",
        "ply": "application/octet-stream",
    }
    return FileResponse(
        path=str(target),
        media_type=media_map[ext],
        filename=filename,
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300"},
    )
