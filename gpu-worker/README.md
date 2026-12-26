# SCARVEX Microsoft TRELLIS GPU Worker

Deployment-ready FastAPI worker connecting the SCARVEX ecosystem (**SCARVEX EDU AI**, **SCARVEX LABS**, **SCARVEX Build**) to Microsoft's official [TRELLIS](https://github.com/microsoft/TRELLIS) 3D AI engine.

> **Current Status:** No GPU backend is connected by default. While disconnected, the SCARVEX web application displays **`3D AI Engine: Ready for Backend Connection`**, keeps generation buttons disabled, and never produces fake 3D models or simulated progress.

## Minimum Hardware Requirements
- **OS:** Linux (Ubuntu 22.04 LTS recommended)
- **GPU:** NVIDIA GPU with **≥ 16 GB VRAM** (A100, A6000, L4/L40S; **24 GB+** recommended for `TRELLIS-text-xlarge`)
- **CUDA:** 11.8 or 12.2 with NVIDIA Container Toolkit
- **Disk:** 50 GB+ SSD for container layers, checkpoints, and temporary outputs

## Verified Official Checkpoints
| Checkpoint | Mode | Approx. Params | Min VRAM |
| --- | --- | --- | --- |
| `microsoft/TRELLIS-image-large` | Image-to-3D (Recommended) | ~1.2B (includes VAEs) | 16 GB |
| `microsoft/TRELLIS-text-xlarge` | Text-to-3D | ~2.0B | 24 GB |
| `microsoft/TRELLIS-text-large` | Text-to-3D | ~1.1B | 16 GB |
| `microsoft/TRELLIS-text-base` | Text-to-3D | ~342M | 16 GB |

Microsoft recommends **text → reference image → `TRELLIS-image-large`** for highest geometric fidelity.

## Quick Deployment (RunPod / Lambda / GCP / AWS)
1. Provision a Linux NVIDIA GPU VM (≥ 16 GB VRAM).
2. Build and run the worker container:
   ```bash
   docker build -t scarvex-trellis-worker ./gpu-worker
   docker run --gpus all -p 8080:8080 \
     -e TRELLIS_WORKER_API_KEY="YOUR_STRONG_RANDOM_TOKEN" \
     -e TRELLIS_DEFAULT_CHECKPOINT="TRELLIS-image-large" \
     scarvex-trellis-worker
   ```
3. Expose port `8080` behind **HTTPS** (Caddy, Nginx, Cloud Load Balancer, or Cloudflare Tunnel).
4. Set environment variables on your SCARVEX Node.js server (never in frontend `VITE_*` variables):
   - `TRELLIS_BACKEND=https://your-gpu-worker.example.com` (alias: `TRELLIS_BACKEND_URL`)
   - `TRELLIS_WORKER=YOUR_STRONG_RANDOM_TOKEN` (alias: `TRELLIS_WORKER_API_KEY`)
   - `TRELLIS_DEFAULT_MODEL=TRELLIS-image-large` (alias: `TRELLIS_DEFAULT_CHECKPOINT`)
   - Optional for native APK/EXE builds only: `VITE_API_BASE_URL=https://your-scarvex-api.example.com`
5. Or connect live as a verified SCARVEX admin using `POST /api/v1/3d/connect` (SSRF-protected, probes `/health` before enabling).

## Standalone Gradio UI (Optional Local/GPU Testing)
For interactive testing directly on a CUDA GPU machine (separate from the FastAPI worker used by SCARVEX):
```bash
pip install gradio google-genai imageio pillow torch
python gpu-worker/gradio_app.py
```
Defaults to **`Lightning (Fastest)`** (`6/6` steps, `512px` textures, `0.90` mesh simplification, `TRELLIS-text-base` for text prompts, and opt-in MP4 video rendering disabled by default) with TF32, cuDNN benchmarking, `torch.inference_mode()`, BF16/FP16 autocast, and smart VRAM keep-warm on GPUs with `>= 24 GB` VRAM. Includes optional Gemini prompt enhancement via `GEMINI_API_KEY`.

### Optional Speed Tuning Env Vars (Worker / Gradio)
- `TRELLIS_KEEP_WARM=true` — Keep both image and text pipelines resident in VRAM (default auto when VRAM ≥ 24 GB).
- `TRELLIS_PREWARM=true` — Pre-load the default pipeline on FastAPI worker startup.
- `SPCONV_ALGO=native` — Avoid slow first-run sparse convolution benchmarking.
- `ATTN_BACKEND=flash-attn` — Use FlashAttention when installed.

## License & Dependency Audit (DO NOT Assume Entire Pipeline Is MIT)
| Component | Maintainer | License | Commercial Note |
| --- | --- | --- | --- |
| `microsoft/TRELLIS` (core code & weights) | Microsoft | **MIT License** | Permissive; keep copyright notice. |
| `nvdiffrast` / `nvdiffrec` | NVIDIA | NVIDIA Source Code License | Review non-commercial clauses before paid SaaS launch. |
| `kaolin` | NVIDIA | NVIDIA Source Code / Kaolin Terms | Review redistribution & commercial SaaS terms. |
| `DINOv2` / `DINOv3` backbones | Meta AI | Meta DINO Model License | Verify exact Hugging Face model card license. |
| `flash-attn` / `xformers` / `spconv` | Open-source authors | BSD-3 / Apache-2.0 (mixed) | Retain license notices in SBOM. |
| `diffoctreerast` / `mipgaussian` | Research authors | Custom / research-only clauses | Audit submodule `LICENSE` files before commercial use. |
