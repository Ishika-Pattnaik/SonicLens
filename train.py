from datetime import datetime
from pathlib import Path
import shutil
import urllib.request
import zipfile

import numpy as np
import pandas as pd
# pyrefly: ignore[import, missing-import]
import soundfile as sf
import torch
import torch.nn as nn
import torch.optim as optim
from torch.optim.lr_scheduler import OneCycleLR
from torch.utils.data import DataLoader, Dataset
from torch.utils.tensorboard import SummaryWriter
import torchaudio
import torchaudio.transforms as T
from tqdm import tqdm

from model import AudioCNN

ESC50_URL = "https://github.com/karolpiczak/ESC-50/archive/master.zip"


def ensure_esc50(data_dir: Path) -> None:
    """Download and extract the ESC-50 dataset if not already present."""
    if (data_dir / "meta" / "esc50.csv").exists():
        return

    data_dir.parent.mkdir(parents=True, exist_ok=True)
    zip_path = data_dir.parent / "esc50.zip"
    extract_dir = data_dir.parent / "_esc50_extract"

    print(f"Downloading ESC-50 dataset to {data_dir}...")
    urllib.request.urlretrieve(ESC50_URL, zip_path)

    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(extract_dir)

    extracted_root = extract_dir / "ESC-50-master"
    if data_dir.exists():
        shutil.rmtree(data_dir)
    shutil.move(str(extracted_root), str(data_dir))

    zip_path.unlink(missing_ok=True)
    shutil.rmtree(extract_dir, ignore_errors=True)
    print("ESC-50 dataset ready.")


class ESC50Dataset(Dataset):
    def __init__(self, data_dir, metadata_file, split="train", transform=None):
        super().__init__()
        self.data_dir = Path(data_dir)
        self.metadata = pd.read_csv(metadata_file)
        self.split = split
        self.transform = transform

        if split == "train":
            self.metadata = self.metadata[self.metadata["fold"] != 5]
        else:
            self.metadata = self.metadata[self.metadata["fold"] == 5]

        self.classes = sorted(self.metadata["category"].unique())
        self.class_to_idx = {cls: idx for idx, cls in enumerate(self.classes)}
        self.metadata["label"] = self.metadata["category"].map(self.class_to_idx)

    def __len__(self):
        return len(self.metadata)

    def __getitem__(self, idx):
        row = self.metadata.iloc[idx]
        audio_path = self.data_dir / "audio" / row["filename"]

        try:
            waveform, _ = torchaudio.load(audio_path)
        except Exception:
            audio_np, _ = sf.read(audio_path, dtype="float32")
            waveform = torch.from_numpy(audio_np)
            waveform = waveform.unsqueeze(0) if waveform.ndim == 1 else waveform.T

        if waveform.shape[0] > 1:
            waveform = torch.mean(waveform, dim=0, keepdim=True)

        spectrogram = self.transform(waveform) if self.transform else waveform
        return spectrogram, row["label"]


def mixup_data(x, y):
    lam = np.random.beta(0.2, 0.2)

    batch_size = x.size(0)
    index = torch.randperm(batch_size).to(x.device)

    mixed_x = lam * x + (1 - lam) * x[index, :]
    y_a, y_b = y, y[index]
    return mixed_x, y_a, y_b, lam


def mixup_criterion(criterion, pred, y_a, y_b, lam):
    return lam * criterion(pred, y_a) + (1 - lam) * criterion(pred, y_b)


def get_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def train(data_dir: Path = Path("esc50-data"), model_dir: Path = Path("models"), num_epochs: int = 100):
    ensure_esc50(data_dir)
    model_dir.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    log_dir = model_dir / "tensorboard_logs" / f"run_{timestamp}"
    writer = SummaryWriter(str(log_dir))

    train_transform = nn.Sequential(
        T.MelSpectrogram(
            sample_rate=22050,
            n_fft=1024,
            hop_length=512,
            n_mels=128,
            f_min=0,
            f_max=11025,
        ),
        T.AmplitudeToDB(),
        T.FrequencyMasking(freq_mask_param=30),
        T.TimeMasking(time_mask_param=80),
    )

    val_transform = nn.Sequential(
        T.MelSpectrogram(
            sample_rate=22050,
            n_fft=1024,
            hop_length=512,
            n_mels=128,
            f_min=0,
            f_max=11025,
        ),
        T.AmplitudeToDB(),
    )

    metadata_file = data_dir / "meta" / "esc50.csv"
    train_dataset = ESC50Dataset(
        data_dir=data_dir, metadata_file=metadata_file, split="train", transform=train_transform
    )
    val_dataset = ESC50Dataset(
        data_dir=data_dir, metadata_file=metadata_file, split="test", transform=val_transform
    )

    print(f"Training samples: {len(train_dataset)}")
    print(f"Val samples: {len(val_dataset)}")

    device = get_device()
    print(f"Using device: {device}")

    num_workers = 2 if device.type == "cuda" else 0
    pin_memory = device.type == "cuda"

    train_dataloader = DataLoader(
        train_dataset, batch_size=32, shuffle=True, num_workers=num_workers, pin_memory=pin_memory
    )
    test_dataloader = DataLoader(
        val_dataset, batch_size=32, shuffle=False, num_workers=num_workers, pin_memory=pin_memory
    )

    model = AudioCNN(num_classes=len(train_dataset.classes))
    model.to(device)

    criterion = nn.CrossEntropyLoss(label_smoothing=0.1)
    optimizer = optim.AdamW(model.parameters(), lr=0.0005, weight_decay=0.01)

    scheduler = OneCycleLR(
        optimizer,
        max_lr=0.002,
        epochs=num_epochs,
        steps_per_epoch=len(train_dataloader),
        pct_start=0.1,
    )

    best_accuracy = 0.0
    best_model_path = model_dir / "best_model.pth"

    print("Starting training")
    for epoch in range(num_epochs):
        model.train()
        epoch_loss = 0.0

        progress_bar = tqdm(train_dataloader, desc=f"Epoch {epoch + 1}/{num_epochs}")
        for data, target in progress_bar:
            data, target = data.to(device), target.to(device)

            if np.random.random() > 0.7:
                data, target_a, target_b, lam = mixup_data(data, target)
                output = model(data)
                loss = mixup_criterion(criterion, output, target_a, target_b, lam)
            else:
                output = model(data)
                loss = criterion(output, target)

            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            scheduler.step()

            epoch_loss += loss.item()
            progress_bar.set_postfix({"Loss": f"{loss.item():.4f}"})

        avg_epoch_loss = epoch_loss / len(train_dataloader)
        writer.add_scalar("Loss/Train", avg_epoch_loss, epoch)
        writer.add_scalar("Learning_Rate", optimizer.param_groups[0]["lr"], epoch)

        model.eval()
        correct = 0
        total = 0
        val_loss = 0.0

        with torch.no_grad():
            for data, target in test_dataloader:
                data, target = data.to(device), target.to(device)
                outputs = model(data)
                loss = criterion(outputs, target)
                val_loss += loss.item()

                _, predicted = torch.max(outputs.data, 1)
                total += target.size(0)
                correct += (predicted == target).sum().item()

        accuracy = 100 * correct / total
        avg_val_loss = val_loss / len(test_dataloader)

        writer.add_scalar("Loss/Validation", avg_val_loss, epoch)
        writer.add_scalar("Accuracy/Validation", accuracy, epoch)

        print(
            f"Epoch {epoch + 1} Loss: {avg_epoch_loss:.4f}, Val Loss: {avg_val_loss:.4f}, Accuracy: {accuracy:.2f}%"
        )

        if accuracy > best_accuracy:
            best_accuracy = accuracy
            torch.save(
                {
                    "model_state_dict": model.state_dict(),
                    "accuracy": accuracy,
                    "epoch": epoch,
                    "classes": train_dataset.classes,
                },
                best_model_path,
            )
            print(f"New best model saved to {best_model_path}: {accuracy:.2f}%")

    writer.close()
    print(f"Training completed! Best accuracy: {best_accuracy:.2f}%")


if __name__ == "__main__":
    train()
