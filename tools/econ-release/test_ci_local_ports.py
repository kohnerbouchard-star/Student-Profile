import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("ci_ports", Path(__file__).with_name("ci-local-ports.py"))
ports = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ports)


class TestRunnerPorts(unittest.TestCase):
    def setUp(self):
        self.cfg = '[api]\nport = 54321 # preserve\n[db]\nport=54322\nshadow_port = 54320\n[other]\nport = 54322\n'
        self.new = {('api', 'port'): 42221, ('db', 'port'): 42222, ('db', 'shadow_port'): 42220}

    def test_replaces_only_intended_keys(self):
        x = ports.rewrite(self.cfg, self.new)
        self.assertIn('port = 42221 # preserve', x)
        self.assertIn('[db]\nport=42222\nshadow_port = 42220', x)
        self.assertTrue(x.endswith('[other]\nport = 54322\n'))

    def test_rejects_missing_key_or_collision(self):
        with self.assertRaises(ValueError):
            ports.rewrite(self.cfg.replace('shadow_port = 54320\n', ''), self.new)
        with self.assertRaises(ValueError):
            ports.rewrite(self.cfg, {k: 42222 for k in self.new})
