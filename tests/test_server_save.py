import json, sys, tempfile, threading, unittest, urllib.error, urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server


def sample(group_name):
    return {
        "format": "sprite-map", "version": 1,
        "sprite": {"width": 2, "height": 1, "filename": "s.png", "mimeType": "image/png", "dataUrl": "data:image/png;base64,AA=="},
        "labelMap": {"encoding": "uint16-row-major", "data": [1, 0]},
        "groups": [{"id": "g", "name": group_name, "index": 1, "parentId": None, "pivot": {"x": 0, "y": 0}, "zIndex": 0, "visible": True, "locked": False}],
    }


class SaveConflictTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.original_projects = server.PROJECTS
        server.PROJECTS = Path(self.tmp.name)
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        server.PROJECTS = self.original_projects
        self.tmp.cleanup()

    def post(self, name, body, overwrite=False):
        url = f"http://127.0.0.1:{self.port}/api/projects/{name}" + ("?overwrite=1" if overwrite else "")
        req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), method="POST", headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def stored_group_name(self, name):
        return json.loads((server.PROJECTS / (name + ".json")).read_text("utf-8"))["groups"][0]["name"]

    def test_projeto_novo_salva_sem_confirmacao(self):
        status, _ = self.post("novo", sample("primeiro"))
        self.assertEqual(status, 200)
        self.assertEqual(self.stored_group_name("novo"), "primeiro")

    def test_nome_existente_retorna_409_e_preserva_o_arquivo(self):
        self.post("meu", sample("original"))
        status, body = self.post("meu", sample("outro"))
        self.assertEqual(status, 409)
        self.assertTrue(body.get("exists"))
        self.assertEqual(self.stored_group_name("meu"), "original")

    def test_overwrite_explicito_atualiza_o_projeto(self):
        self.post("meu", sample("original"))
        status, _ = self.post("meu", sample("atualizado"), overwrite=True)
        self.assertEqual(status, 200)
        self.assertEqual(self.stored_group_name("meu"), "atualizado")

    def assert_rejected(self, body, fragment):
        status, response = self.post("invalido", body)
        self.assertEqual(status, 400)
        self.assertIn(fragment, response.get("error", ""))
        self.assertFalse((server.PROJECTS / "invalido.json").exists())

    def test_rotulo_orfao_e_rejeitado(self):
        body = sample("a")
        body["labelMap"]["data"] = [9, 0]
        self.assert_rejected(body, "índice de grupo inexistente")

    def test_id_duplicado_e_rejeitado(self):
        body = sample("a")
        body["groups"].append(dict(body["groups"][0], index=2))
        self.assert_rejected(body, "duplicado")

    def test_parent_desconhecido_e_rejeitado(self):
        body = sample("a")
        body["groups"][0]["parentId"] = "nao-existe"
        self.assert_rejected(body, "parentId desconhecido")

    def test_ciclo_de_hierarquia_e_rejeitado(self):
        body = sample("a")
        body["groups"][0]["parentId"] = "b"
        body["groups"].append(dict(body["groups"][0], id="b", index=2, parentId="g"))
        self.assert_rejected(body, "Ciclo")

    def test_pivo_ausente_e_rejeitado(self):
        body = sample("a")
        del body["groups"][0]["pivot"]
        self.assert_rejected(body, "Pivô")

    def test_tipos_invalidos_sao_rejeitados(self):
        cases = {
            "version bool": (lambda b: b.__setitem__("version", True), "Formato"),
            "width bool": (lambda b: b["sprite"].__setitem__("width", True), "Dimensões"),
            "index bool": (lambda b: b["groups"][0].__setitem__("index", True), "índices"),
            "rotulo bool": (lambda b: b["labelMap"]["data"].__setitem__(0, True), "Índice de pixel"),
            "pivo bool": (lambda b: b["groups"][0].__setitem__("pivot", {"x": True, "y": 0}), "Pivô"),
            "parentId lista": (lambda b: b["groups"][0].__setitem__("parentId", ["g"]), "parentId inválido"),
            "parentId objeto": (lambda b: b["groups"][0].__setitem__("parentId", {"id": "g"}), "parentId inválido"),
        }
        for name, (mutate, fragment) in cases.items():
            with self.subTest(name):
                body = sample("a")
                mutate(body)
                self.assert_rejected(body, fragment)


if __name__ == "__main__":
    unittest.main()
