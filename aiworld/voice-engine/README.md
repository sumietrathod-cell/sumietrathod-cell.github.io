# AAROHAN local narration prototype

Status: local narration prototype. Offline inference has produced QA audio from synthetic scripts. Pronunciation, speed across machines, and integration into the browser exporter still need review. The prototype uses a third-party pretrained model and runs on the local machine.

Model: [AI4Bharat Indic Parler-TTS](https://huggingface.co/ai4bharat/indic-parler-tts), Apache-2.0 as stated on the model card. Review and accept the model access conditions yourself before downloading; do not publish access tokens. The 0.9B parameter model needs adequate memory and storage; a GPU is helpful. CPU inference may be slow. Dependencies and compatible versions must be verified in a local virtual environment before production use. Follow the official installation instructions on the model card.

## Environment check

Run `python generate.py --check` to check dependency availability and the offline cache without downloading or loading the model. A passing check confirms the presence of the model weights and both tokenizers. Inference and audio quality still require a separate test. Generation is offline by default; use `--allow-download` only after personally accepting the model access conditions and checking compute costs.

For a custom Hugging Face cache, set `HF_HUB_CACHE` to the directory that directly contains the `models--ai4bharat--indic-parler-tts` and `models--google--flan-t5-large` folders. On the existing AAROHAN Windows workspace, this is the `.aarohi-model-cache` folder.

## Proposed local workflow

1. Export a TXT narration script from Business Ambassador.
2. Once the model and dependencies are installed locally following their official documentation, run:
   `python generate.py --language gu --script narration.txt --output narration.wav`
3. Listen to the WAV and confirm pronunciation and duration. Use only public service descriptions, not customer or confidential data.
4. Select that WAV in the Ambassador Video Studio and export. The current browser exporter accepts 3-30 seconds. The generator rejects silent, non-finite, invalid, or out-of-range audio before export; adjust the script and regenerate when necessary. Existing WAV files are never overwritten.
5. Repeat with `hi` or `en` if needed. The generator uses the model's female voice presets Neha for Gujarati, Divya for Hindi, and Mary for English.

The script does not expose a network listener or upload text. Initial model/dependency downloads need network access. Model access and compute may incur costs depending on the environment; no paid provider has been set up. Real audio quality, speed, commercial deployment requirements and browser export remain unverified.

## Lightweight Gujarati option

When the Gujarati Indic Tiny TTS model and its Python package are already
available locally, pass its folder with `--gujarati-model` to use the female
Gujarati voice on CPU. Add the trusted package directory to `PYTHONPATH` if
it is not installed in the selected Python environment. The checked-in
generator does not download this model.

```text
python generate.py --check --gujarati-model /path/to/gujarati-model
python generate.py --language gu --gujarati-model /path/to/gujarati-model --script narration.txt --output narration-gu.wav
```

Output retains the same mono PCM WAV and duration checks as the default
backend. Keep the [model's attribution](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-gujarati)
with any shared model material.

## Local studio and API

Run `python studio.py` from this directory in the same environment used for the CLI.
Open `http://127.0.0.1:8766/`, select Gujarati, Hindi, or English, and enter a narration
script. The studio plays the result and offers a WAV download. To use the lightweight
Gujarati model, launch with `python studio.py --gujarati-model /path/to/gujarati-model`.
The first English or Hindi generation on CPU can take several minutes.

`POST /api/narration` accepts JSON with `language` (`gu`, `hi`, or `en`) and `text`
(1-500 characters). It returns `audio/wav` or a JSON error. The server listens on
loopback and runs one generation at a time. It uses installed models and cleans up
its temporary input and output files after the request. It is a local prototype for
testing narration before integrating it into Aarohi.
