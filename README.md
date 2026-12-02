# Audio CNN

## Features

- 🧠 Deep Audio CNN for sound classification
- 🧱 ResNet-style architecture with residual blocks
- 🎼 Mel Spectrogram audio-to-image conversion
- 🎛️ Data augmentation with Mixup & Time/Frequency Masking
- ⚡ Local GPU/CPU inference with FastAPI
- 📊 Interactive Next.js & React dashboard
- 👁️ Visualization of internal CNN feature maps
- 📈 Real-time audio classification with confidence scores
- 🌊 Waveform and Spectrogram visualization
- 🚀 FastAPI inference endpoint
- ⚙️ Optimized training with AdamW & OneCycleLR scheduler
- 📈 TensorBoard integration for training analysis
- 🛡️ Batch Normalization for stable & fast training
- 🎨 Modern UI with Tailwind CSS & Shadcn UI
- ✅ Pydantic data validation for robust API requests

## Prerequisites

- Python 3.12
- Node.js 18.18 or newer
- npm

## First-time setup

### 1. Clone the repository

```bash
git clone https://github.com/Ishika-Pattnaik/SonicLens.git
cd SonicLens
```

### 2. Create and activate a Python virtual environment

macOS/Linux:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

Windows (PowerShell):

```powershell
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
```

### 3. Install the backend dependencies

```bash
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

### 4. Train or provide the model

The backend requires `models/best_model.pth`. Train it locally with:

```bash
python train.py
```

Training downloads the ESC-50 dataset and saves checkpoints under `models/`. If you already have a compatible `best_model.pth`, place it in `models/` instead.

### 5. Start the backend

From the repository root:

```bash
python main.py
```

The API runs at `http://localhost:8000`. Verify it in a browser or terminal:

```bash
curl http://localhost:8000/health
```

Keep this terminal running. It uses CUDA, Apple Metal (MPS), or CPU automatically when available.

### 6. Install and start the frontend

Open a second terminal in the repository root:

```bash
cd audio-cnn-visualisation
npm install
npm run dev
```

Open `http://localhost:3000`. The frontend is configured to send inference requests to `http://localhost:8000`.

## Running again

After the first setup, start the backend and frontend from separate terminals:

```bash
# Terminal 1, repository root
source .venv/bin/activate
python main.py
```

```bash
# Terminal 2, repository root
cd audio-cnn-visualisation
npm run dev
```
