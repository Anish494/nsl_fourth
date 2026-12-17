from pathlib import Path

import torch
import yaml

MODEL_DIR = Path(__file__).resolve().parents[2] / "sign_model"


def load_config():
    with (MODEL_DIR / "config.yaml").open("r", encoding="utf-8") as file:
        config = yaml.safe_load(file)

    use_cuda = config["device"]["use_cuda"] and torch.cuda.is_available()
    config["device"] = torch.device("cuda" if use_cuda else "cpu")

    for key, value in config["paths"].items():
        config["paths"][key] = MODEL_DIR / value

    return config