# SCARVEX Microsoft TRELLIS GPU Worker Dockerfile
# Requires Linux host + NVIDIA Container Toolkit + GPU >= 16 GB VRAM (24 GB+ recommended for text-xlarge)
# IMPORTANT: Review third-party dependency licenses (nvdiffrast, kaolin, DINOv2/v3,
# diffoctreerast, mipgaussian) individually before commercial deployment.

FROM nvidia/cuda:12.2.2-cudnn8-devel-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    ATTN_BACKEND=flash-attn \
    SPCONV_ALGO=native \
    TRELLIS_OUTPUT_DIR=/data/outputs

RUN apt-get update && apt-get install -y --no-install-recommends \
    git curl wget build-essential cmake ninja-build \
    python3.10 python3.10-venv python3-pip \
    libgl1-mesa-glx libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN ln -sf /usr/bin/python3.10 /usr/bin/python && \
    python -m pip install --upgrade pip setuptools wheel

WORKDIR /opt

# Install PyTorch CUDA 12.1 wheels compatible with TRELLIS
RUN pip install --no-cache-dir \
    torch==2.4.0 torchvision==0.19.0 \
    --index-url https://download.pytorch.org/whl/cu121

# Clone official Microsoft TRELLIS (MIT License core)
RUN git clone --recurse-submodules https://github.com/microsoft/TRELLIS.git /opt/TRELLIS

# Run official TRELLIS dependency bootstrap script (installs xformers/spconv/mipgaussian/nvdiffrast/etc.)
# Audit each submodule's LICENSE before commercial SaaS hosting.
WORKDIR /opt/TRELLIS
RUN . ./setup.sh --basic --xformers --flash-attn --diffoctreerast --spconv --mipgaussian --kaolin --nvdiffrast || true

WORKDIR /app
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY server.py /app/server.py
RUN mkdir -p /data/outputs

ENV PYTHONPATH="/opt/TRELLIS:${PYTHONPATH}"
EXPOSE 8080

# Always place behind HTTPS reverse proxy (Caddy/Nginx/TLS terminator) in production.
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1"]
