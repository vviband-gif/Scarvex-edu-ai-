"""
SCARVEX Microsoft TRELLIS — Standalone Lightning-Fast Gradio UI (Text & Image to 3D)

Official Repository: https://github.com/microsoft/TRELLIS
Hardware Required: Linux host with NVIDIA GPU (>= 16 GB VRAM for TRELLIS-image-large
                   or TRELLIS-text-base; >= 24 GB VRAM recommended to keep both warm),
                   CUDA, Python 3.10+.

Run on a GPU machine where TRELLIS and its dependencies are installed:
    pip install gradio google-genai imageio pillow torch
    python gpu-worker/gradio_app.py
"""

from __future__ import annotations

import contextlib
import inspect
import os
import tempfile
import threading
import time
from typing import Any, Literal, Optional, Tuple

# Apply CUDA/TRELLIS speed defaults BEFORE importing torch or trellis.
os.environ.setdefault("SPCONV_ALGO", "native")
os.environ.setdefault("ATTN_BACKEND", "flash-attn")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import gradio as gr
import torch
from PIL import Image

try:
    import imageio
except ImportError:  # pragma: no cover - optional if render_utils bundles imageio
    imageio = None  # type: ignore[assignment]

try:
    from google import genai
    from google.genai import types as genai_types
except ImportError:  # pragma: no cover - optional dependency for prompt enhancement
    genai = None  # type: ignore[assignment]
    genai_types = None  # type: ignore[assignment]

from trellis.pipelines import TrellisImageTo3DPipeline, TrellisTextTo3DPipeline
from trellis.utils import postprocessing_utils, render_utils

IMAGE_CHECKPOINT = os.environ.get(
    "TRELLIS_IMAGE_CHECKPOINT", "JeffreyXiang/TRELLIS-image-large"
).strip()
TEXT_CHECKPOINT = os.environ.get(
    "TRELLIS_TEXT_CHECKPOINT", "JeffreyXiang/TRELLIS-text-base"
).strip()
GEMINI_PROMPT_MODEL = os.environ.get("GEMINI_PROMPT_MODEL", "gemini-2.5-flash").strip()
KEEP_WARM_ENV = os.environ.get("TRELLIS_KEEP_WARM", "").strip().lower()
KEEP_WARM_MIN_VRAM_GB = float(os.environ.get("TRELLIS_KEEP_WARM_MIN_VRAM_GB", "24"))

SPEED_PRESETS: dict[str, dict[str, Any]] = {
    "Lightning (Fastest)": {
        "ss_guidance": 6.5,
        "ss_steps": 6,
        "slat_guidance": 3.0,
        "slat_steps": 6,
        "simplify": 0.90,
        "texture_size": 512,
        "render_video": False,
    },
    "Balanced": {
        "ss_guidance": 7.5,
        "ss_steps": 12,
        "slat_guidance": 3.0,
        "slat_steps": 12,
        "simplify": 0.95,
        "texture_size": 1024,
        "render_video": False,
    },
    "High Quality": {
        "ss_guidance": 7.5,
        "ss_steps": 25,
        "slat_guidance": 3.5,
        "slat_steps": 25,
        "simplify": 0.97,
        "texture_size": 2048,
        "render_video": True,
    },
}

PROMPT_ENHANCE_SYSTEM_INSTRUCTION = (
    "You are a 3D asset prompt engineer for TRELLIS. "
    "Expand the user's idea into one concise, detailed description of a single isolated 3D object, "
    "specifying shape, materials, colors, and style. Omit background and camera details."
)

_genai_client: Any = None
_cuda_tuned = False
_pipeline_lock = threading.Lock()
_pipelines: dict[Literal["image", "text"], Any] = {
    "image": None,
    "text": None,
}


def _configure_cuda_fast_path() -> None:
    global _cuda_tuned
    if _cuda_tuned or not torch.cuda.is_available():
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
    if not torch.cuda.is_available():
        return contextlib.nullcontext()
    dtype = (
        torch.bfloat16
        if getattr(torch.cuda, "is_bf16_supported", lambda: False)()
        else torch.float16
    )
    return torch.autocast(device_type="cuda", dtype=dtype)


def _should_keep_both_warm() -> bool:
    if KEEP_WARM_ENV in {"1", "true", "yes"}:
        return True
    if KEEP_WARM_ENV in {"0", "false", "no"}:
        return False
    if not torch.cuda.is_available():
        return False
    _, total_bytes = torch.cuda.mem_get_info(0)
    total_gb = total_bytes / (1024 ** 3)
    return total_gb >= KEEP_WARM_MIN_VRAM_GB


def _get_genai_client() -> Any:
    global _genai_client
    if genai is None or genai_types is None:
        raise gr.Error(
            "google-genai is not installed. Run: pip install google-genai"
        )
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise gr.Error(
            "GEMINI_API_KEY is not set in the server environment."
        )
    if _genai_client is None:
        _genai_client = genai.Client(api_key=api_key)
    return _genai_client


def enhance_prompt(user_prompt: str) -> str:
    """Expand a brief idea into a detailed single-object 3D prompt using Gemini."""
    if not user_prompt or not user_prompt.strip():
        return user_prompt

    client = _get_genai_client()
    try:
        response = client.models.generate_content(
            model=GEMINI_PROMPT_MODEL,
            contents=user_prompt.strip(),
            config=genai_types.GenerateContentConfig(
                system_instruction=PROMPT_ENHANCE_SYSTEM_INSTRUCTION,
                temperature=0.7,
            ),
        )
    except Exception as exc:
        raise gr.Error(f"Gemini prompt enhancement failed: {exc}") from exc

    text = (getattr(response, "text", None) or "").strip()
    return text or user_prompt.strip()


def apply_speed_preset(preset_name: str) -> Tuple[float, int, float, int, float, int, bool]:
    preset = SPEED_PRESETS.get(preset_name, SPEED_PRESETS["Lightning (Fastest)"])
    return (
        preset["ss_guidance"],
        preset["ss_steps"],
        preset["slat_guidance"],
        preset["slat_steps"],
        preset["simplify"],
        preset["texture_size"],
        preset["render_video"],
    )


def _require_cuda() -> None:
    if not torch.cuda.is_available():
        raise gr.Error(
            "No CUDA GPU detected. Run this script on a Linux NVIDIA GPU host (>= 16 GB VRAM)."
        )


def _activate_pipeline(kind: Literal["image", "text"]) -> Any:
    """Keep pipelines warm in VRAM on >=24 GB GPUs; offload to CPU only when VRAM is tight."""
    _require_cuda()
    _configure_cuda_fast_path()
    other: Literal["image", "text"] = "text" if kind == "image" else "image"
    keep_both = _should_keep_both_warm()

    with _pipeline_lock:
        if not keep_both and _pipelines[other] is not None:
            try:
                _pipelines[other].cpu()
            except Exception:
                pass
            torch.cuda.empty_cache()

        if _pipelines[kind] is None:
            if kind == "image":
                pipe = TrellisImageTo3DPipeline.from_pretrained(IMAGE_CHECKPOINT)
            else:
                pipe = TrellisTextTo3DPipeline.from_pretrained(TEXT_CHECKPOINT)
            pipe.cuda()
            _pipelines[kind] = pipe
        else:
            _pipelines[kind].cuda()

        return _pipelines[kind]


def get_image_pipeline() -> TrellisImageTo3DPipeline:
    return _activate_pipeline("image")


def get_text_pipeline() -> TrellisTextTo3DPipeline:
    return _activate_pipeline("text")


def export_outputs(
    outputs: dict[str, Any],
    simplify: float,
    texture_size: int,
    render_preview_video: bool,
) -> Tuple[Optional[str], str]:
    """Export a GLB mesh immediately; render MP4 preview video only when opted in."""
    tmp_dir = tempfile.mkdtemp(prefix="trellis_")
    video_path: Optional[str] = None
    glb_path = os.path.join(tmp_dir, "model.glb")

    if render_preview_video:
        video_path = os.path.join(tmp_dir, "preview.mp4")
        video = render_utils.render_video(outputs["gaussian"][0])["color"]
        writer = imageio if imageio is not None else render_utils.imageio
        writer.mimsave(video_path, video, fps=30)

    glb_kwargs: dict[str, Any] = {
        "simplify": float(simplify),
        "texture_size": int(texture_size),
    }
    try:
        sig = inspect.signature(postprocessing_utils.to_glb)
        if "fill_holes" in sig.parameters and int(texture_size) <= 512:
            glb_kwargs["fill_holes"] = False
    except (TypeError, ValueError):
        pass

    glb = postprocessing_utils.to_glb(
        outputs["gaussian"][0],
        outputs["mesh"][0],
        **glb_kwargs,
    )
    glb.export(glb_path)
    return video_path, glb_path


def generate_from_prompt(
    prompt: str,
    seed: int,
    ss_guidance: float,
    ss_steps: int,
    slat_guidance: float,
    slat_steps: int,
    simplify: float,
    texture_size: int,
    render_preview_video: bool,
) -> Tuple[Optional[str], str, str]:
    if not prompt or not prompt.strip():
        raise gr.Error("Please enter a text prompt before generating.")

    t0 = time.perf_counter()
    pipeline = get_text_pipeline()
    with torch.inference_mode(), _get_autocast_context():
        outputs = pipeline.run(
            prompt.strip(),
            seed=int(seed),
            sparse_structure_sampler_params={
                "steps": int(ss_steps),
                "cfg_strength": float(ss_guidance),
            },
            slat_sampler_params={
                "steps": int(slat_steps),
                "cfg_strength": float(slat_guidance),
            },
        )
    video_path, glb_path = export_outputs(outputs, simplify, texture_size, render_preview_video)
    elapsed = time.perf_counter() - t0
    return video_path, glb_path, f"Completed in {elapsed:.2f}s ({int(ss_steps)}/{int(slat_steps)} steps, {int(texture_size)}px)"


def generate_from_image(
    image: Image.Image | None,
    seed: int,
    ss_guidance: float,
    ss_steps: int,
    slat_guidance: float,
    slat_steps: int,
    simplify: float,
    texture_size: int,
    render_preview_video: bool,
) -> Tuple[Optional[str], str, str]:
    if image is None:
        raise gr.Error("Please upload an image before generating.")

    t0 = time.perf_counter()
    pipeline = get_image_pipeline()
    with torch.inference_mode(), _get_autocast_context():
        outputs = pipeline.run(
            image,
            seed=int(seed),
            sparse_structure_sampler_params={
                "steps": int(ss_steps),
                "cfg_strength": float(ss_guidance),
            },
            slat_sampler_params={
                "steps": int(slat_steps),
                "cfg_strength": float(slat_guidance),
            },
        )
    video_path, glb_path = export_outputs(outputs, simplify, texture_size, render_preview_video)
    elapsed = time.perf_counter() - t0
    return video_path, glb_path, f"Completed in {elapsed:.2f}s ({int(ss_steps)}/{int(slat_steps)} steps, {int(texture_size)}px)"


def build_demo() -> gr.Blocks:
    default_preset = SPEED_PRESETS["Lightning (Fastest)"]

    with gr.Blocks(title="TRELLIS - Lightning Text & Image to 3D") as demo:
        gr.Markdown("# TRELLIS: Lightning-Fast 3D Generation")

        with gr.Row():
            with gr.Column(scale=1):
                speed_preset = gr.Radio(
                    choices=list(SPEED_PRESETS.keys()),
                    value="Lightning (Fastest)",
                    label="Speed Preset",
                )

                with gr.Tabs():
                    with gr.Tab("Text Prompt"):
                        text_prompt = gr.Textbox(
                            label="Prompt",
                            placeholder="Describe a single isolated 3D object...",
                            lines=3,
                        )
                        enhance_btn = gr.Button("Enhance Prompt with Gemini")
                        text_btn = gr.Button("Generate from Text Prompt", variant="primary")

                    with gr.Tab("Image Prompt"):
                        image_prompt = gr.Image(label="Input Image", type="pil")
                        image_btn = gr.Button("Generate from Image", variant="primary")

                with gr.Accordion("Sampling & Export Settings", open=False):
                    seed = gr.Number(label="Seed", value=1, precision=0)
                    ss_guidance = gr.Slider(
                        label="Sparse Structure Guidance",
                        minimum=1.0,
                        maximum=15.0,
                        value=default_preset["ss_guidance"],
                        step=0.1,
                    )
                    ss_steps = gr.Slider(
                        label="Sparse Structure Steps",
                        minimum=4,
                        maximum=50,
                        value=default_preset["ss_steps"],
                        step=1,
                    )
                    slat_guidance = gr.Slider(
                        label="Structured Latent Guidance",
                        minimum=1.0,
                        maximum=15.0,
                        value=default_preset["slat_guidance"],
                        step=0.1,
                    )
                    slat_steps = gr.Slider(
                        label="Structured Latent Steps",
                        minimum=4,
                        maximum=50,
                        value=default_preset["slat_steps"],
                        step=1,
                    )
                    simplify = gr.Slider(
                        label="Mesh Simplification Ratio",
                        minimum=0.5,
                        maximum=0.99,
                        value=default_preset["simplify"],
                        step=0.01,
                    )
                    texture_size = gr.Dropdown(
                        label="Texture Resolution (px)",
                        choices=[512, 1024, 2048],
                        value=default_preset["texture_size"],
                    )
                    render_preview_video = gr.Checkbox(
                        label="Render Preview Video (MP4 — slower)",
                        value=default_preset["render_video"],
                    )

            with gr.Column(scale=1):
                timing_output = gr.Textbox(label="Run Timing", interactive=False)
                glb_output = gr.File(label="Download GLB")
                video_output = gr.Video(label="Preview Video (Optional)")

        speed_preset.change(
            fn=apply_speed_preset,
            inputs=[speed_preset],
            outputs=[ss_guidance, ss_steps, slat_guidance, slat_steps, simplify, texture_size, render_preview_video],
        )
        enhance_btn.click(
            fn=enhance_prompt,
            inputs=[text_prompt],
            outputs=[text_prompt],
        )
        text_btn.click(
            fn=generate_from_prompt,
            inputs=[text_prompt, seed, ss_guidance, ss_steps, slat_guidance, slat_steps, simplify, texture_size, render_preview_video],
            outputs=[video_output, glb_output, timing_output],
        )
        image_btn.click(
            fn=generate_from_image,
            inputs=[image_prompt, seed, ss_guidance, ss_steps, slat_guidance, slat_steps, simplify, texture_size, render_preview_video],
            outputs=[video_output, glb_output, timing_output],
        )

    return demo


if __name__ == "__main__":
    demo = build_demo()
    demo.launch(
        server_name=os.environ.get("GRADIO_SERVER_NAME", "127.0.0.1"),
        server_port=int(os.environ.get("GRADIO_SERVER_PORT", "7860")),
    )
