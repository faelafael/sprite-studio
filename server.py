#!/usr/bin/env python3
"""Sprite Studio: servidor estático e armazenamento de mapas JSON."""
import json, os, re, tempfile
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
PROJECTS = ROOT / "projects"
PROJECTS.mkdir(exist_ok=True)
HOST, PORT = "127.0.0.1", 3004
MAX_BODY = 32 * 1024 * 1024
NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$")

def validate_map(data):
    if not isinstance(data, dict) or data.get("format") != "sprite-map" or data.get("version") != 1:
        return False, "Formato inválido; esperado sprite-map v1."
    sprite, lm, groups = data.get("sprite"), data.get("labelMap"), data.get("groups")
    if not isinstance(sprite, dict) or not isinstance(lm, dict) or not isinstance(groups, list):
        return False, "O mapa precisa conter sprite, labelMap e groups."
    w, h = sprite.get("width"), sprite.get("height")
    if not isinstance(w, int) or not isinstance(h, int) or not (1 <= w <= 2048 and 1 <= h <= 2048):
        return False, "Dimensões inválidas."
    values = lm.get("data")
    if not isinstance(values, list) or len(values) != w * h:
        return False, "Quantidade de rótulos diferente de width × height."
    if any(not isinstance(v, int) or not 0 <= v <= 65535 for v in values):
        return False, "Índice de pixel inválido."
    indexes = set()
    for group in groups:
        if not isinstance(group, dict):
            return False, "Grupo inválido."
        idx = group.get("index")
        if not isinstance(idx, int) or not 1 <= idx <= 65535 or idx in indexes:
            return False, "Os índices dos grupos precisam ser únicos (1–65535)."
        indexes.add(idx)
    return True, ""

class Handler(BaseHTTPRequestHandler):
    server_version = "SpriteStudio/0.1"
    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)
    def send_json(self, status, value):
        raw = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)
    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path == "/api/projects":
            items = []
            for f in sorted(PROJECTS.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
                st = f.stat()
                items.append({"name": f.stem, "updatedAt": datetime.fromtimestamp(st.st_mtime, timezone.utc).isoformat(), "size": st.st_size})
            return self.send_json(200, {"projects": items})
        if path.startswith("/api/projects/"):
            name = path.removeprefix("/api/projects/").removesuffix(".json")
            if not NAME_RE.fullmatch(name):
                return self.send_json(400, {"error": "Nome inválido."})
            file = PROJECTS / (name + ".json")
            if not file.is_file():
                return self.send_json(404, {"error": "Projeto não encontrado."})
            return self.send_json(200, json.loads(file.read_text("utf-8")))
        relative = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (ROOT / relative).resolve()
        if ROOT not in target.parents and target != ROOT:
            return self.send_json(403, {"error": "Acesso negado."})
        if not target.is_file():
            return self.send_json(404, {"error": "Arquivo não encontrado."})
        content = target.read_bytes()
        mime = {".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png"}.get(target.suffix.lower(), "application/octet-stream")
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)
    def do_POST(self):
        path = unquote(urlparse(self.path).path)
        if not path.startswith("/api/projects/"):
            return self.send_json(404, {"error": "Rota não encontrada."})
        name = path.removeprefix("/api/projects/").removesuffix(".json")
        if not NAME_RE.fullmatch(name):
            return self.send_json(400, {"error": "Nome inválido."})
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BODY:
            return self.send_json(413, {"error": "JSON vazio ou maior que 32 MB."})
        try:
            data = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return self.send_json(400, {"error": "JSON inválido."})
        ok, message = validate_map(data)
        if not ok:
            return self.send_json(400, {"error": message})
        fd, temp = tempfile.mkstemp(prefix=".save-", suffix=".tmp", dir=PROJECTS)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                json.dump(data, stream, ensure_ascii=False, separators=(",", ":"))
            os.replace(temp, PROJECTS / (name + ".json"))
        finally:
            if os.path.exists(temp):
                os.unlink(temp)
        dest = PROJECTS / (name + ".json")
        return self.send_json(200, {"ok": True, "name": name, "updatedAt": datetime.now(timezone.utc).isoformat(), "size": dest.stat().st_size})

if __name__ == "__main__":
    print(f"Sprite Studio em http://{HOST}:{PORT}", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
