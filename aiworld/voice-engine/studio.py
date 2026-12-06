"""Serve the offline AAROHAN voice studio on the loopback interface."""

import argparse
from functools import lru_cache
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from multiprocessing import get_context
from pathlib import Path
from traceback import print_exc
from threading import Lock
from urllib.parse import parse_qs

from generate import (
    DELIVERY_STYLES, SPEAKERS, check_audio, generate_local, generate_parler,
    local_model_issues, narration_segments, parler_speakers, render_with_pauses, validate,
)
from transcribe import LANGUAGES, MAX_AUDIO_BYTES, transcribe_wav

ROOT = Path(__file__).resolve().parent
MAX_REQUEST_BYTES = 4096
LIGHTWEIGHT_VOICE = "Aarohi"
PACE_SPEEDS = {"standard": 1.0, "relaxed": 0.90}
MAX_CACHED_SCRIPT_CHARS = 160
MAX_CACHED_RECORDINGS = 12
MAX_CACHED_PHRASE_CHARS = 80
MAX_CACHED_PHRASES = 16


def wav_bytes(audio, rate):
    import soundfile as sf

    check_audio(audio, rate, standalone_wav=True)
    output = io.BytesIO()
    sf.write(output, audio, rate, format="WAV", subtype="PCM_16")
    return output.getvalue()


def run_parler_worker(connection):
    @lru_cache(maxsize=MAX_CACHED_PHRASES)
    def cached_phrase(text, language, voice, style):
        return generate_parler(text, language, offline=True, voice=voice, delivery=style)

    with connection:
        while True:
            try:
                segments, language, voice = connection.recv()
            except EOFError:
                return
            try:
                def synthesize_phrase(text, style):
                    if len(text) <= MAX_CACHED_PHRASE_CHARS:
                        return cached_phrase(text, language, voice, style)
                    return generate_parler(text, language, offline=True, voice=voice, delivery=style)

                audio, rate = render_with_pauses(segments, synthesize_phrase)
                output = wav_bytes(audio, rate)
            except Exception:
                print_exc()
                connection.send(None)
            else:
                connection.send(output)


class ParlerWorker:
    def __init__(self):
        self.process = None
        self.connection = None

    def generate(self, segments, language, voice):
        if self.process is None or not self.process.is_alive():
            self.close()
            context = get_context("spawn")
            connection, child = context.Pipe()
            try:
                process = context.Process(target=run_parler_worker, args=(child,), daemon=True)
                process.start()
            except BaseException:
                connection.close()
                raise
            finally:
                child.close()
            self.process, self.connection = process, connection
        try:
            self.connection.send((segments, language, voice))
            if not self.connection.poll(600):
                self.close()
                raise TimeoutError("Narration generation timed out.")
            output = self.connection.recv()
        except (EOFError, OSError):
            self.close()
            raise
        if output is None:
            raise RuntimeError("The local voice model could not produce audio.")
        return output

    def close(self):
        if self.connection is not None:
            self.connection.close()
            self.connection = None
        if self.process is not None:
            if self.process.is_alive():
                self.process.terminate()
            self.process.join()
            self.process.close()
            self.process = None


class StudioServer(ThreadingHTTPServer):
    def __init__(self, port, gujarati_model, *, hindi_model=None, english_model=None, speech_model=None):
        self.parler_worker = ParlerWorker()
        super().__init__(("127.0.0.1", port), StudioHandler)
        self.host = f"127.0.0.1:{self.server_port}"
        self.origin = f"http://{self.host}"
        self.local_models = {"gu": gujarati_model, "hi": hindi_model, "en": english_model}
        self.speech_model = speech_model
        self.generation_lock = Lock()
        self.cached_narration = lru_cache(maxsize=MAX_CACHED_RECORDINGS)(self.synthesize)

    def voices(self, language):
        voices = parler_speakers(language)
        if self.local_models[language]:
            return (LIGHTWEIGHT_VOICE, *voices)
        return voices

    def generate(self, segments, language, voice, pace="standard"):
        if sum(len(text) for text, _style in segments) <= MAX_CACHED_SCRIPT_CHARS:
            return self.cached_narration(tuple(segments), language, voice, pace)
        return self.synthesize(segments, language, voice, pace)

    def synthesize(self, segments, language, voice, pace):
        if voice == LIGHTWEIGHT_VOICE:
            model = self.local_models[language]
            issues = local_model_issues(model, language)
            if issues:
                raise ValueError(" ".join(issues))
            return wav_bytes(*render_with_pauses(
                segments,
                lambda text, _style: generate_local(model, text, language, speed=PACE_SPEEDS[pace]),
            ))
        return self.parler_worker.generate(segments, language, voice)

    def server_close(self):
        super().server_close()
        self.parler_worker.close()
        if hasattr(self, "cached_narration"):
            self.cached_narration.cache_clear()


class StudioHandler(BaseHTTPRequestHandler):
    def respond(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def json_response(self, status, payload):
        self.respond(status, "application/json; charset=utf-8", json.dumps(payload).encode())

    def allowed(self):
        origin = self.headers.get("Origin")
        if self.headers.get("Host") == self.server.host and origin in (None, self.server.origin):
            return True
        self.json_response(HTTPStatus.FORBIDDEN, {"error": "Open the studio using its local URL."})
        return False

    def do_GET(self):
        if not self.allowed():
            return
        if self.path == "/":
            self.respond(HTTPStatus.OK, "text/html; charset=utf-8", (ROOT / "studio.html").read_bytes())
        elif self.path == "/api/voices":
            self.json_response(HTTPStatus.OK, {language: self.server.voices(language) for language in SPEAKERS})
        elif self.path == "/api/capabilities":
            self.json_response(HTTPStatus.OK, {"transcription": self.server.speech_model is not None})
        else:
            self.json_response(HTTPStatus.NOT_FOUND, {"error": "Not found."})

    def do_POST(self):
        if not self.allowed():
            return
        path, _, query = self.path.partition("?")
        if path == "/api/transcription":
            self.transcribe_request(query)
            return
        if self.path != "/api/narration":
            self.json_response(HTTPStatus.NOT_FOUND, {"error": "Not found."})
            return
        if self.headers.get_content_type() != "application/json":
            self.json_response(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"error": "Send application/json."})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= MAX_REQUEST_BYTES:
                raise ValueError
            data = json.loads(self.rfile.read(size))
            text, language = data["text"], data["language"]
            if not isinstance(text, str) or not isinstance(language, str) or language not in SPEAKERS:
                raise ValueError
            text = validate(text, language)
        except (KeyError, TypeError, ValueError):
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": "Choose a language and enter 1-500 characters."})
            return
        voices = self.server.voices(language)
        voice = data.get("voice", voices[0])
        if voice not in voices:
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": "Choose a voice for the selected language."})
            return
        pace = data.get("pace", "standard")
        if (
            not isinstance(pace, str)
            or pace not in PACE_SPEEDS
            or (pace != "standard" and voice != LIGHTWEIGHT_VOICE)
        ):
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": "Choose a pace supported by the selected voice."})
            return
        delivery = data.get("delivery", "neutral")
        if (
            not isinstance(delivery, str)
            or delivery not in DELIVERY_STYLES
            or (delivery != "neutral" and voice == LIGHTWEIGHT_VOICE)
        ):
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": "Choose a delivery style supported by the selected voice."})
            return
        try:
            segments = narration_segments(text, delivery, allow_delivery=voice != LIGHTWEIGHT_VOICE)
        except ValueError as error:
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return
        if not self.server.generation_lock.acquire(blocking=False):
            self.json_response(HTTPStatus.CONFLICT, {"error": "A narration is still generating. Try again when it finishes."})
            return
        try:
            audio = self.server.generate(segments, language, voice, pace)
        except TimeoutError:
            self.json_response(HTTPStatus.GATEWAY_TIMEOUT, {"error": "Generation timed out. Try a shorter script."})
        except (EOFError, OSError, ValueError, ImportError, RuntimeError):
            self.json_response(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Generation failed. Check the studio terminal for details."})
        else:
            self.respond(HTTPStatus.OK, "audio/wav", audio)
        finally:
            self.server.generation_lock.release()

    def transcribe_request(self, query):
        if self.server.speech_model is None:
            self.json_response(HTTPStatus.NOT_FOUND, {"error": "Configure a local speech recognition model first."})
            return
        if self.headers.get_content_type() != "audio/wav":
            self.json_response(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"error": "Send a WAV as audio/wav."})
            return
        language, *extra = parse_qs(query).get("language", [""])
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if not 1 <= size <= MAX_AUDIO_BYTES:
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": "Choose a WAV smaller than 8 MiB."})
            return
        if extra or language not in LANGUAGES:
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": "Choose Gujarati, Hindi, or English."})
            return
        if not self.server.generation_lock.acquire(blocking=False):
            self.json_response(HTTPStatus.CONFLICT, {"error": "The studio is busy. Try again shortly."})
            return
        try:
            transcript = transcribe_wav(self.rfile.read(size), language, self.server.speech_model)
        except ValueError as error:
            self.json_response(HTTPStatus.BAD_REQUEST, {"error": str(error)})
        except (OSError, ImportError, RuntimeError):
            print_exc()
            self.json_response(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Local speech recognition failed."})
        else:
            self.json_response(HTTPStatus.OK, {"text": transcript})
        finally:
            self.server.generation_lock.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--gujarati-model", type=Path)
    parser.add_argument("--hindi-model", type=Path)
    parser.add_argument("--english-model", type=Path)
    parser.add_argument("--speech-model", type=Path)
    args = parser.parse_args()
    with StudioServer(
        args.port, args.gujarati_model, hindi_model=args.hindi_model, english_model=args.english_model,
        speech_model=args.speech_model,
    ) as server:
        print(f"AAROHAN Voice Studio: {server.origin}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
