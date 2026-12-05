"""Local narration prototype using AI4Bharat Indic Parler-TTS.
No web server, no credentials in source, no voice cloning.
Model access conditions must be accepted separately.
"""
import argparse
from functools import lru_cache
import importlib.util
import json
import os
import re
from pathlib import Path

MODEL = "ai4bharat/indic-parler-tts"
SPEAKERS = {"gu": "Neha", "hi": "Divya", "en": "Mary"}
ALTERNATE_SPEAKERS = {"gu": "Yash", "hi": "Rohit", "en": "Thoma"}
PAUSE_MARKER = "[pause]"
PAUSE_SECONDS = 0.55
DELIVERY_STYLES = {
    "neutral": "speaks clearly in a professional, moderately paced and friendly narration.",
    "warm": "speaks warmly and conversationally with gentle emphasis and expressive intonation.",
    "reassuring": "speaks calmly and reassuringly with a gentle tone, steady rhythm and clear articulation.",
}
GUJARATI_PRONUNCIATIONS = {
    "AAROHAN AI WORLD": "આરોહણ એ આઈ વર્લ્ડ",
    "AAROHI": "આરોહી",
    "CRM": "સી આર એમ",
    "RPA": "આર પી એ",
    "WHATSAPP": "વોટ્સએપ",
}
GUJARATI_TERMS = re.compile(
    r"\b(?:" + "|".join(map(re.escape, GUJARATI_PRONUNCIATIONS)) + r")\b", re.IGNORECASE | re.ASCII
)
DELIVERY_MARKER = re.compile(r"\[([a-z]+)\]")


def gujarati_pronunciation(text):
    return GUJARATI_TERMS.sub(lambda match: GUJARATI_PRONUNCIATIONS[match[0].upper()], text)


def parler_speakers(language):
    return (SPEAKERS[language], ALTERNATE_SPEAKERS[language])

def validate(text, language):
    text = text.strip()
    if language not in SPEAKERS or not text or len(text) > 500:
        raise ValueError("Choose gu, hi or en and provide 1-500 characters.")
    return text

DEPENDENCIES = ("torch", "soundfile", "numpy", "parler_tts", "transformers")
GUJARATI_DEPENDENCIES = ("torch", "soundfile", "numpy", "safetensors", "indic_tiny_tts")

def missing_dependencies(dependencies):
    return [name for name in dependencies if importlib.util.find_spec(name) is None]

def cache_root():
    configured = os.getenv("HF_HUB_CACHE") or os.getenv("HUGGINGFACE_HUB_CACHE")
    if configured:
        return Path(os.path.expandvars(configured)).expanduser()
    base = Path(os.getenv("XDG_CACHE_HOME") or Path.home() / ".cache")
    hf_home = os.getenv("HF_HOME") or str(base / "huggingface")
    return Path(os.path.expandvars(hf_home)).expanduser() / "hub"

def cached_snapshot(cache, repository):
    model_cache = cache / ("models--" + repository.replace("/", "--"))
    try:
        revision = (model_cache / "refs" / "main").read_text(encoding="utf-8").strip()
    except OSError:
        return None
    if not revision or any(char not in "0123456789abcdef" for char in revision):
        return None
    snapshot = model_cache / "snapshots" / revision
    return snapshot if snapshot.is_dir() else None

def cached_file(snapshot, name):
    try:
        return snapshot is not None and (snapshot / name).is_file() and (snapshot / name).stat().st_size > 0
    except OSError:
        return False

def offline_cache_issues(cache):
    model = cached_snapshot(cache, MODEL)
    if model is None:
        return [f"No cached snapshot for {MODEL}."]
    issues = []
    if not cached_file(model, "model.safetensors"):
        issues.append("Model weights are missing or empty.")
    if not cached_file(model, "tokenizer.json"):
        issues.append("The narration tokenizer is missing or empty.")
    try:
        config = json.loads((model / "config.json").read_text(encoding="utf-8"))
        encoder = config["text_encoder"]["_name_or_path"]
        if not isinstance(encoder, str) or not encoder:
            raise ValueError
    except (OSError, KeyError, TypeError, ValueError):
        return issues + ["The model config does not identify the style tokenizer."]
    style = cached_snapshot(cache, encoder)
    if not any(cached_file(style, name) for name in ("tokenizer.json", "spiece.model")):
        issues.append(f"The style tokenizer for {encoder} is missing or empty.")
    return issues

def local_model_issues(folder, language):
    issues = [
        f"Missing or empty model file: {name}."
        for name in ("config.json", "model.safetensors", "vocoder.safetensors")
        if not cached_file(folder, name)
    ]
    if issues:
        return issues
    try:
        config = json.loads((folder / "config.json").read_text(encoding="utf-8"))
        if config.get("language") == language and "female" in config.get("voices", {}):
            return []
    except (OSError, AttributeError, TypeError, ValueError):
        pass
    return [f"The local model must declare {language} and a female voice."]


def gujarati_model_issues(folder):
    return local_model_issues(folder, "gu")

@lru_cache(maxsize=len(SPEAKERS))
def load_local_model(folder):
    from indic_tiny_tts import TinyTTS

    print(f"Loading the lightweight model from {folder.name} on CPU...", flush=True)
    return TinyTTS.from_pretrained(str(folder), device="cpu", threads=2)


def generate_local(folder, text, language, speed=1.0):
    model = load_local_model(folder.resolve())
    if language == "gu":
        text = gujarati_pronunciation(text)
    return model.synthesize(text, voice="female", speed=speed), model.sample_rate


def generate_gujarati(folder, text, speed=1.0):
    return generate_local(folder, text, "gu", speed)


def narration_segments(text, default_delivery="neutral", allow_delivery=True):
    segments = [part.strip() for part in text.split(PAUSE_MARKER)]
    if len(segments) > 7 or not all(segments):
        raise ValueError("Use up to six pauses, with spoken text on both sides.")
    result = []
    for segment in segments:
        delivery = default_delivery
        if marker := DELIVERY_MARKER.match(segment):
            delivery = marker[1]
            segment = segment[marker.end():].strip()
            if delivery not in DELIVERY_STYLES or not allow_delivery or not segment:
                raise ValueError("Start a spoken phrase with a delivery style supported by the voice.")
        if any(marker[1] in DELIVERY_STYLES for marker in DELIVERY_MARKER.finditer(segment)):
            raise ValueError("Put one delivery marker at the beginning of a phrase, after any pause.")
        result.append((segment, delivery))
    return result


def render_with_pauses(segments, synthesize):
    if len(segments) == 1:
        return synthesize(*segments[0])

    import numpy as np

    pieces = []
    for segment, delivery in segments:
        audio, rate = synthesize(segment, delivery)
        check_audio(audio, rate, standalone_wav=True)
        if pieces:
            pieces.append(np.zeros(round(rate * PAUSE_SECONDS), dtype=audio.dtype))
        pieces.append(audio)
    return np.concatenate(pieces), rate


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--language", choices=SPEAKERS)
    p.add_argument("--voice", help="Choose a named Parler voice for the narration language.")
    p.add_argument("--script", type=Path)
    p.add_argument("--output", type=Path)
    p.add_argument("--gujarati-model", type=Path, help="Use an installed Indic Tiny TTS Gujarati model folder, offline.")
    p.add_argument("--check", action="store_true", help="Check dependencies and the offline cache without generating or downloading.")
    p.add_argument("--standalone-wav", action="store_true", help="Write a standalone WAV without the Video Studio duration limits.")
    p.add_argument("--allow-download", action="store_true", help="Allow model downloads only after reviewing and accepting access conditions.")
    args = p.parse_args()
    if args.gujarati_model is not None and (args.allow_download or args.language not in (None, "gu")):
        p.error("--gujarati-model is offline and supports only --language gu.")
    if args.voice and (args.gujarati_model or not args.language or args.voice not in parler_speakers(args.language)):
        p.error("Choose a Parler voice supported for the selected language.")
    missing = missing_dependencies(GUJARATI_DEPENDENCIES if args.gujarati_model else DEPENDENCIES)
    if args.check:
        print("Missing dependencies: " + (", ".join(missing) if missing else "none detected"))
        if args.gujarati_model:
            print(f"Gujarati model folder: {args.gujarati_model}")
            issues = gujarati_model_issues(args.gujarati_model)
        else:
            cache = cache_root()
            print(f"Model cache: {cache}")
            issues = offline_cache_issues(cache)
        print("Cache issues: " + ("; ".join(issues) if issues else "none detected"))
        print("This check does not load the model or generate audio.")
        return 1 if missing or issues else 0
    if not all((args.language, args.script, args.output)):
        p.error("Provide --language, --script and --output, or use --check.")
    if missing:
        p.error("Missing dependencies: " + ", ".join(missing))
    if args.gujarati_model:
        issues = gujarati_model_issues(args.gujarati_model)
        if issues:
            p.error(" ".join(issues))
    offline = not args.allow_download
    if args.output.suffix.lower() != ".wav" or args.output.exists():
        p.error("Choose a new WAV output file; existing files are never overwritten.")
    text = validate(args.script.read_text(encoding="utf-8-sig"), args.language)
    print("Loading audio and model dependencies...", flush=True)
    import soundfile as sf

    if args.gujarati_model:
        audio, rate = generate_gujarati(args.gujarati_model, text)
    else:
        audio, rate = generate_parler(text, args.language, offline, args.voice)
    check_audio(audio, rate, args.standalone_wav)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    # Exclusive create preserves existing files. Remove only this attempt's partial output on write failure.
    target = args.output.open("xb")
    try:
        with target:
            sf.write(target, audio, rate, format="WAV", subtype="PCM_16")
    except BaseException:
        args.output.unlink(missing_ok=True)
        raise
    print(f"Saved {args.output}; duration {audio.size/rate:.1f}s")
    print("Review the audio before using it in a promotional video.")

def check_audio(audio, rate, standalone_wav):
    import numpy as np

    if audio.ndim != 1 or audio.size == 0 or not np.isfinite(audio).all() or rate <= 0:
        raise ValueError("Generated audio is invalid; no file was saved.")
    if not standalone_wav and not 3 <= audio.size / rate <= 30:
        raise ValueError("Narration duration must be 3-30 seconds for Video Studio. Adjust the script and retry.")
    if not np.any(audio):
        raise ValueError("Generated audio is silent; no file was saved.")


@lru_cache(maxsize=1)
def load_parler_model(offline):
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    print(f"Loading model on {device}...", flush=True)
    model = ParlerTTSForConditionalGeneration.from_pretrained(MODEL, local_files_only=offline).to(device).eval()
    print("Loading the narration and style tokenizers...", flush=True)
    tokenizer = AutoTokenizer.from_pretrained(MODEL, local_files_only=offline)
    style_tokenizer = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path, local_files_only=offline)
    return model, tokenizer, style_tokenizer, device


def generate_parler(text, language, offline, voice=None, delivery="neutral"):
    import torch

    voice = voice or SPEAKERS[language]
    if voice not in parler_speakers(language):
        raise ValueError("The selected voice does not support this language.")
    model, tokenizer, style_tokenizer, device = load_parler_model(offline)
    gender = "female" if voice == SPEAKERS[language] else "male"
    style = f"{voice} is a {gender} speaker who {DELIVERY_STYLES[delivery]} Very clear audio."
    if language == "gu":
        text = gujarati_pronunciation(text)
    description = style_tokenizer(style, return_tensors="pt").to(device)
    prompt = tokenizer(text, return_tensors="pt").to(device)
    print(f"Generating {language} narration with {voice}...", flush=True)
    with torch.inference_mode():
        generated = model.generate(input_ids=description.input_ids,
            attention_mask=description.attention_mask,
            prompt_input_ids=prompt.input_ids,
            prompt_attention_mask=prompt.attention_mask)
    return generated.cpu().float().numpy().squeeze(), model.config.sampling_rate

if __name__ == "__main__":
    raise SystemExit(main())
