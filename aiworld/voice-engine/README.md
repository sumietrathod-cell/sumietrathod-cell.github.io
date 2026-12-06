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
Open `http://127.0.0.1:8766/`, select a language and a named voice, and enter a narration
script. The studio plays the result and offers a WAV download. To use the lightweight
Gujarati model, launch with `python studio.py --gujarati-model /path/to/gujarati-model`.
The default Gujarati voice then appears as Aarohi, a studio name for the
lightweight model's female voice. The other choices use the model names Neha and
Yash for Gujarati, Divya and Rohit for Hindi, and Mary and Thoma for English.
Parler requests share a worker and can take several minutes on CPU.

`GET /api/voices` lists accepted voice IDs by language. `POST /api/narration`
accepts JSON with `language` (`gu`, `hi`, or `en`), `text` (1-500 characters),
and an optional `voice` ID. Omitting `voice` selects the first voice in the
catalog for that language. The API returns `audio/wav` or a JSON error and runs
one generation at a time. It uses installed models and keeps request and response
audio data in memory. The server listens on loopback for local narration tests.

The lightweight Gujarati Aarohi voice also accepts an optional `pace` of
`standard` or `relaxed`. The studio labels both recordings so you can compare
the same script at the two speaking rates.

Insert `[pause]` between spoken phrases to add a 0.55-second pause. The API
accepts up to six markers per request. Indic Parler voices also support the
optional `delivery` field, with `neutral` and `warm` presets. The warm preset
provides a style instruction to the model. Results vary by voice and script.

The Parler presets include a calm and reassuring delivery. To vary the tone
within one narration, use a marker at the start of each phrase, for example
`[warm] Hello! [pause] [reassuring] I can help with your booking.` Available
markers are `[neutral]`, `[warm]` and `[reassuring]`. Phrases without a
marker use the selected delivery style. Gujarati synthesis applies AAROHAN's
pronunciation glossary for the company name, Aarohi, CRM, RPA and WhatsApp.

## Credits and model licenses

The local Gujarati voice uses Sulabh Katiyar's [Indic Tiny TTS: Gujarati](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-gujarati) acoustic weights under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), trained on AI4Bharat's [Rasa dataset](https://huggingface.co/datasets/ai4bharat/Rasa). Its [Vocos vocoder](https://huggingface.co/charactr/vocos-mel-24khz) is provided under MIT. Review the Gujarati model's third-party notices for the runtime and optional romanized-input data before distributing them.

The expressive voices use [Indic Parler-TTS](https://huggingface.co/ai4bharat/indic-parler-tts) by AI4Bharat and the Hugging Face audio team, listed under [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0). Follow the model access conditions and preserve applicable licenses and notices when distributing model files.

## Repeating short responses

The studio keeps up to 12 short recordings in memory until it closes. The
expressive worker also reuses up to 16 short phrases with the same language,
voice and delivery. New phrases still require model inference. No recordings
from these caches are written to disk.

## Play a preview as it generates

Select Play while generating for Gujarati, Hindi or English. The studio sends
one phrase at a time and plays each completed phrase while generating the next.
The final WAV uses the scripted pauses regardless of how long synthesis takes.
The first phrase still depends on model load and inference. Expressive voices,
including the current Hindi and English voices, can run much slower on CPU.

## Fast previews in all three languages

Install the current Indic Tiny TTS runtime from the model distribution and
pass paths to any installed lightweight models when starting Studio.

```text
python studio.py --gujarati-model /path/to/gujarati --hindi-model /path/to/hindi --english-model /path/to/english
```

Aarohi appears as a fast voice only for the languages whose models were
configured. Expressive voices continue to use the separate Indic Parler worker.
The lightweight Hindi model is [Indic Tiny TTS Hindi](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-hindi)
with Rasa training data from AI4Bharat. The lightweight Indian English
benchmark uses [Indic Tiny TTS English](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-english)
and credits the [IISc SYSPIN LIMMITS dataset](https://huggingface.co/datasets/iAkashPaul/limmits-2024).
Both model cards list CC BY 4.0. Review the English dataset and speaker rights
before any distribution or commercial deployment.

## Offline transcription prototype

Add `--speech-model /path/to/whisper-base` to the Studio command to enable
**Transcribe a WAV**. The local folder must contain the model weights and
processor files from [OpenAI Whisper base](https://huggingface.co/openai/whisper-base).
This path uses the installed Transformers, PyTorch, soundfile, NumPy and SciPy
packages. It loads local safetensors with network model fetching disabled.

Choose Gujarati, Hindi or English and upload a mono or stereo WAV up to 15
seconds (8 MiB limit). The studio can copy recognized text into the narration
script for review. The transcription API reads audio from the request body
and keeps it in memory, and it returns a JSON transcript. This is a local
testing workflow using recordings. Browser microphone and phone call
workflows have not been validated here.
