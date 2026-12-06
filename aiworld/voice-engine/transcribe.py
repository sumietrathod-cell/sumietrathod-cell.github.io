"""Offline speech recognition for the local Aarohi studio."""

from functools import lru_cache
from io import BytesIO
from math import gcd


LANGUAGES = {"gu": "gujarati", "hi": "hindi", "en": "english"}
MAX_AUDIO_BYTES = 8 * 1024 * 1024
MAX_AUDIO_SECONDS = 15
TARGET_SAMPLE_RATE = 16000


def read_wav(payload):
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly

    try:
        with sf.SoundFile(BytesIO(payload)) as wav:
            rate = wav.samplerate
            if wav.format not in {"WAV", "WAVEX", "RF64"} or wav.channels not in (1, 2):
                raise ValueError("Choose a mono or stereo WAV.")
            if not 8000 <= rate <= 96000 or not rate // 4 <= wav.frames <= MAX_AUDIO_SECONDS * rate:
                raise ValueError("Choose a WAV between 0.25 and 15 seconds, at 8-96 kHz.")
            samples = wav.read(dtype="float32", always_2d=True).mean(axis=1)
    except sf.LibsndfileError as error:
        raise ValueError("The selected file is not a readable WAV.") from error
    if not np.isfinite(samples).all() or np.sqrt(np.mean(samples ** 2)) < 0.0005:
        raise ValueError("The WAV does not contain audible speech.")
    if rate != TARGET_SAMPLE_RATE:
        factor = gcd(rate, TARGET_SAMPLE_RATE)
        samples = resample_poly(samples, TARGET_SAMPLE_RATE // factor, rate // factor)
    return samples


@lru_cache(maxsize=1)
def load_recognizer(model_path):
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    processor = WhisperProcessor.from_pretrained(str(model_path), local_files_only=True)
    model = WhisperForConditionalGeneration.from_pretrained(
        str(model_path), local_files_only=True, use_safetensors=True,
    ).eval()
    return processor, model


def transcribe_wav(payload, language, model_path):
    import torch

    samples = read_wav(payload)
    processor, model = load_recognizer(model_path.resolve())
    inputs = processor(
        samples, sampling_rate=TARGET_SAMPLE_RATE, return_tensors="pt", return_attention_mask=True,
    )
    with torch.inference_mode():
        output = model.generate(
            inputs.input_features, attention_mask=inputs.attention_mask,
            task="transcribe", language=LANGUAGES[language], max_new_tokens=96,
        )
    return processor.batch_decode(output, skip_special_tokens=True)[0].strip()
