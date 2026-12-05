"""Serve the offline AAROHAN voice studio on the loopback interface."""

import argparse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Lock

from generate import SPEAKERS, check_audio, generate_gujarati, gujarati_model_issues, validate

ROOT = Path(__file__).resolve().parent
MAX_REQUEST_BYTES = 4096


def synthesize(text, language, gujarati_model):
    if language == "gu" and gujarati_model:
        issues = gujarati_model_issues(gujarati_model)
        if issues:
            raise ValueError(" ".join(issues))
        import soundfile as sf

        audio, rate = generate_gujarati(gujarati_model, text)
        check_audio(audio, rate, standalone_wav=True)
        output = io.BytesIO()
        sf.write(output, audio, rate, format="WAV", subtype="PCM_16")
        return output.getvalue()

    with tempfile.TemporaryDirectory(prefix="aarohan-voice-") as directory:
        script = Path(directory) / "script.txt"
        audio = Path(directory) / "voice.wav"
        script.write_text(text, encoding="utf-8")
        command = [
            sys.executable, str(ROOT / "generate.py"),
            "--language", language, "--script", str(script), "--output", str(audio),
            "--standalone-wav",
        ]
        subprocess.run(command, check=True, timeout=600)
        return audio.read_bytes()


class StudioServer(ThreadingHTTPServer):
    def __init__(self, port, gujarati_model):
        super().__init__(("127.0.0.1", port), StudioHandler)
        self.host = f"127.0.0.1:{self.server_port}"
        self.origin = f"http://{self.host}"
        self.gujarati_model = gujarati_model
        self.generation_lock = Lock()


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
        else:
            self.json_response(HTTPStatus.NOT_FOUND, {"error": "Not found."})

    def do_POST(self):
        if not self.allowed():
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
        if not self.server.generation_lock.acquire(blocking=False):
            self.json_response(HTTPStatus.CONFLICT, {"error": "A narration is still generating. Try again when it finishes."})
            return
        try:
            audio = synthesize(text, language, self.server.gujarati_model)
        except subprocess.TimeoutExpired:
            self.json_response(HTTPStatus.GATEWAY_TIMEOUT, {"error": "Generation timed out. Try a shorter script."})
        except (OSError, ValueError, ImportError, RuntimeError, subprocess.CalledProcessError):
            self.json_response(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Generation failed. Check the studio terminal for details."})
        else:
            self.respond(HTTPStatus.OK, "audio/wav", audio)
        finally:
            self.server.generation_lock.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--gujarati-model", type=Path)
    args = parser.parse_args()
    with StudioServer(args.port, args.gujarati_model) as server:
        print(f"AAROHAN Voice Studio: {server.origin}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
