#!/usr/bin/env python3
"""Sprite Studio: servidor estático e armazenamento de mapas JSON."""
import json, os, re, tempfile
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlencode, urlparse
from urllib.request import Request, urlopen

ATLAS_DATASET = "Angais/pixel-art-atlas-1.4m"
ATLAS_CONFIG = "default"
ATLAS_SPLIT = "train"
ATLAS_API = "https://datasets-server.huggingface.co"

def atlas_json(endpoint, **params):
    query = urlencode({"dataset": ATLAS_DATASET, "config": ATLAS_CONFIG, "split": ATLAS_SPLIT, **params})
    request = Request(f"{ATLAS_API}/{endpoint}?{query}", headers={"User-Agent": "SpriteStudio/1.0"})
    with urlopen(request, timeout=45) as response:
        return json.loads(response.read().decode("utf-8"))

ROOT = Path(__file__).resolve().parent
PROJECTS = ROOT / "projects"
PROJECTS.mkdir(exist_ok=True)
HOST, PORT = "127.0.0.1", 3004
MAX_BODY = 32 * 1024 * 1024
NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$")

def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def validate_map(data):
    """Mesmo contrato de sprite-map.js (SpriteMap.validate): a API não grava mapas que o editor não abre."""
    if not isinstance(data, dict) or data.get("format") != "sprite-map" or not is_int(data.get("version")) or data.get("version") != 1:
        return False, "Formato inválido; esperado sprite-map v1."
    sprite, lm, groups = data.get("sprite"), data.get("labelMap"), data.get("groups")
    if not isinstance(sprite, dict) or not isinstance(lm, dict) or not isinstance(groups, list):
        return False, "O mapa precisa conter sprite, labelMap e groups."
    w, h = sprite.get("width"), sprite.get("height")
    if not is_int(w) or not is_int(h) or not (1 <= w <= 2048 and 1 <= h <= 2048):
        return False, "Dimensões inválidas."
    if lm.get("encoding") != "uint16-row-major":
        return False, "Encoding do labelMap não suportado."
    values = lm.get("data")
    if not isinstance(values, list) or len(values) != w * h:
        return False, "Quantidade de rótulos diferente de width × height."
    if any(not is_int(v) or not 0 <= v <= 65535 for v in values):
        return False, "Índice de pixel inválido."
    ids, indexes, parents = set(), set(), {}
    for group in groups:
        if not isinstance(group, dict):
            return False, "Grupo inválido."
        gid = group.get("id")
        if not isinstance(gid, str) or not gid:
            return False, "Grupo sem id."
        if gid in ids:
            return False, f"id de grupo duplicado: {gid}."
        ids.add(gid)
        idx = group.get("index")
        if not is_int(idx) or not 1 <= idx <= 65535 or idx in indexes:
            return False, "Os índices dos grupos precisam ser únicos (1–65535)."
        indexes.add(idx)
        pivot = group.get("pivot")
        if not isinstance(pivot, dict) or not all(is_num(pivot.get(k)) for k in ("x", "y")):
            return False, f"Pivô inválido em {gid}."
        parent = group.get("parentId")
        if parent is not None and not isinstance(parent, str):
            return False, f"parentId inválido em {gid}."
        parents[gid] = parent
    for gid, parent in parents.items():
        if parent is not None and parent not in ids:
            return False, f"parentId desconhecido em {gid}."
    for gid in parents:
        seen, cursor = set(), gid
        while cursor is not None:
            if cursor in seen:
                return False, f"Ciclo de hierarquia em {gid}."
            seen.add(cursor)
            cursor = parents[cursor]
    if any(v and v not in indexes for v in values):
        return False, "Pixel aponta para um índice de grupo inexistente."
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
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        query = parse_qs(parsed.query)

        if path == "/api/atlas/search":
            term = query.get("q", [""])[0].strip()
            if len(term) < 2:
                return self.send_json(400, {"error": "Digite pelo menos 2 caracteres para buscar."})
            try:
                offset = max(0, int(query.get("offset", ["0"])[0]))
                length = min(40, max(1, int(query.get("length", ["24"])[0])))
                data = atlas_json("search", query=term, offset=offset, length=length)
                results = []
                for item in data.get("rows", []):
                    row = item.get("row", {})
                    image = row.get("image") or {}
                    if not isinstance(image, dict) or not image.get("src"):
                        continue
                    results.append({
                        "rowIndex": item.get("row_idx"),
                        "rowId": row.get("row_id"),
                        "caption": row.get("caption", ""),
                        "subject": row.get("subject", ""),
                        "src": image["src"],
                        "width": image.get("width", 16),
                        "height": image.get("height", 16),
                    })
                return self.send_json(200, {
                    "query": term,
                    "offset": offset,
                    "total": data.get("num_rows_total", len(results)),
                    "results": results,
                })
            except (ValueError, TypeError):
                return self.send_json(400, {"error": "Paginação inválida."})
            except Exception as exc:
                return self.send_json(502, {"error": "O Hugging Face não respondeu à busca.", "detail": str(exc)[:240]})

        if path == "/api/atlas/asset":
            try:
                row_index = int(query.get("row_idx", ["-1"])[0])
                if not 0 <= row_index < 1_500_000:
                    raise ValueError
                data = atlas_json("rows", offset=row_index, length=1)
                rows = data.get("rows", [])
                if not rows or rows[0].get("row_idx") != row_index:
                    return self.send_json(404, {"error": "Sprite não encontrado no atlas."})
                image = rows[0].get("row", {}).get("image") or {}
                src = image.get("src") if isinstance(image, dict) else None
                if not src:
                    return self.send_json(404, {"error": "O registro não contém imagem."})
                request = Request(src, headers={"User-Agent": "SpriteStudio/1.0"})
                with urlopen(request, timeout=45) as response:
                    content = response.read(8 * 1024 * 1024 + 1)
                if len(content) > 8 * 1024 * 1024:
                    return self.send_json(502, {"error": "Imagem maior que 8 MB."})
                if content.startswith(b"\x89PNG\r\n\x1a\n"):
                    mime = "image/png"
                elif content.startswith(b"\xff\xd8\xff"):
                    mime = "image/jpeg"
                elif content[:6] in (b"GIF87a", b"GIF89a"):
                    mime = "image/gif"
                elif len(content) > 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
                    mime = "image/webp"
                else:
                    return self.send_json(502, {"error": "O Hugging Face não retornou um arquivo de imagem válido."})
                self.send_response(200)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(len(content)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(content)
                return
            except (ValueError, TypeError):
                return self.send_json(400, {"error": "Identificador do sprite inválido."})
            except Exception as exc:
                return self.send_json(502, {"error": "Não foi possível carregar o sprite.", "detail": str(exc)[:240]})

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
        target = PROJECTS / (name + ".json")
        overwrite = parse_qs(urlparse(self.path).query).get("overwrite", ["0"])[0] == "1"
        if target.exists() and not overwrite:
            return self.send_json(409, {"error": "Já existe um projeto com este nome.", "exists": True})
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
