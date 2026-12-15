import json
import socket
import subprocess
import tempfile
import time
from pathlib import Path
import unittest
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


class RunningServer(unittest.TestCase):
    def start(self, config=None):
        filename = "parameters.json"
        if config is not None:
            directory = tempfile.TemporaryDirectory()
            self.addCleanup(directory.cleanup)
            filename = Path(directory.name) / "config.json"
            filename.write_text(json.dumps(config))

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        self.root = f"http://127.0.0.1:{port}"
        self.url = self.root + "/api/parameters"
        process = subprocess.Popen(["./paramserver", filename, str(port)])
        self.addCleanup(process.wait, 3)
        self.addCleanup(process.terminate)
        for _ in range(100):
            try:
                self.read()
                return
            except URLError:
                time.sleep(0.02)
        self.fail("Server did not start")

    def read(self):
        with urlopen(self.url, timeout=2) as response:
            return {k: p["value"] for k, p in json.load(response).items()}

    def write(self, key, value):
        body = json.dumps({"path": key, "value": value}).encode()
        try:
            with urlopen(Request(self.url, body, method="PUT"), timeout=2) as response:
                return response.status
        except HTTPError as error:
            return error.code


class ServerTest(RunningServer):
    def test_custom_tree_without_controller(self):
        self.start([
            {"path": "/line/a/speed", "default": 15, "min": 0, "max": 30, "writable": True},
            {"path": "/line/b/speed", "default": 10, "min": 0, "max": 30, "writable": False},
            {"path": "/line/run", "default": False, "writable": True},
        ])
        self.assertEqual(self.write("/line/a/speed", 31), 400)
        self.assertEqual(self.write("/line/a/speed", 22), 204)
        self.assertEqual(self.write("/line/b/speed", 20), 403)
        self.assertEqual(self.write("/line/run", True), 204)
        self.assertEqual(self.read(), {
            "/line/a/speed": 22, "/line/b/speed": 10, "/line/run": True
        })

    def test_remapped_controller(self):
        config = json.loads(Path("parameters.json").read_text())
        paths = config["controller"]["paths"]
        renamed = {p["path"]: f"/rack/channel/{i}" for i, p in enumerate(config["parameters"])}
        for p in config["parameters"]:
            p["path"] = renamed[p["path"]]
        for role in paths:
            paths[role] = renamed[paths[role]]
        self.start(config)
        self.assertEqual(self.write(paths["Target"], 50), 204)
        time.sleep(0.2)
        state = self.read()
        self.assertEqual(set(state), set(renamed.values()))
        self.assertTrue(state[paths["Heater"]])
        self.assertGreater(state[paths["Actual"]], 20)
        self.assertEqual(self.write(paths["Target"], 20), 204)
        time.sleep(0.2)
        self.assertFalse(self.read()[paths["Heater"]])

    def test_permissions_and_validation(self):
        self.start()
        with urlopen(self.root, timeout=2) as response:
            self.assertIn(b"Parameter monitor", response.read())
        self.assertEqual(self.write("/thermal/Actual", 25), 403)
        self.assertEqual(self.write("/thermal/Heater", True), 403)
        self.assertEqual(self.write("/thermal/Missing", 1), 404)
        self.assertEqual(self.write("/thermal/Target", True), 400)
        self.assertEqual(self.write("/thermal/Cp", 0), 400)
        self.assertEqual(self.read()["/thermal/Target"], 42)

    def test_target_tracking(self):
        self.start()
        self.assertEqual(self.write("/thermal/Target", 24), 204)
        time.sleep(1.2)
        state = self.read()
        self.assertAlmostEqual(state["/thermal/Actual"], 24, delta=1)
        self.assertFalse(state["/thermal/Heater"])
        self.assertEqual(self.write("/thermal/Target", 50), 204)
        time.sleep(0.3)
        self.assertTrue(self.read()["/thermal/Heater"])
        self.assertGreater(self.read()["/thermal/Actual"], state["/thermal/Actual"])

    def test_switch_from_pid_to_bang_bang(self):
        # Zero PID gains keep the initially cold heater off despite a positive error.
        config = json.loads(Path("parameters.json").read_text())
        paths = config["controller"]["paths"]
        defaults = {paths["PID"]: True, paths["Kp"]: 0, paths["Ki"]: 0, paths["Kd"]: 0}
        for parameter in config["parameters"]:
            if parameter["path"] in defaults:
                parameter["default"] = defaults[parameter["path"]]
        self.start(config)
        time.sleep(0.2)
        state = self.read()
        self.assertFalse(state[paths["Heater"]])
        self.assertEqual(state[paths["Actual"]], 20)

        self.assertEqual(self.write(paths["PID"], False), 204)
        time.sleep(0.2)
        state = self.read()
        self.assertTrue(state[paths["Heater"]])
        self.assertGreater(state[paths["Actual"]], 20)

    def test_parallel_access(self):
        self.start()
        def cycle(i):
            self.assertEqual(self.write("/thermal/Target", 30 + i), 204)
            # Another client may write between this client's PUT and GET.
            self.assertIn(self.read()["/thermal/Target"], range(30, 50))

        with ThreadPoolExecutor(4) as pool:
            list(pool.map(cycle, range(20)))


if __name__ == "__main__":
    unittest.main()
