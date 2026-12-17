"""The client against a fake server: everything that can go wrong on the way."""

import json
import os
import socket
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

from accuard import (Accuard, AccuardApiError, AccuardConnectionError, AccuardError,
                     AccuardOutcomeUnknown)
from accuard.client import Decision, SendResult

KEY = "ac_agt_secret-value-000001"


class Fake(BaseHTTPRequestHandler):
    reply = (200, b"{}", {})
    seen = []

    def _go(self):
        length = int(self.headers.get("content-length") or 0)
        Fake.seen.append((self.command, self.path, dict(self.headers), self.rfile.read(length)))
        if Fake.reply is None:  # hang up without answering
            self.connection.shutdown(socket.SHUT_RDWR)
            self.close_connection = True
            return
        status, body, headers = Fake.reply
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = _go

    def log_message(self, *args):
        pass


class ClientTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), Fake)
        cls.url = f"http://127.0.0.1:{cls.server.server_port}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        Fake.seen = []
        self.acc = Accuard(self.url, KEY, timeout=5)

    def reply(self, status, payload, **headers):
        Fake.reply = (status, payload if isinstance(payload, bytes)
                      else json.dumps(payload).encode(), headers)

    def test_remote_needs_https_and_a_key(self):
        with self.assertRaisesRegex(AccuardError, "https"):
            Accuard("http://accuard.example.com", KEY)
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(AccuardError, "key"):
                Accuard(self.url)
        self.assertNotIn("secret", repr(self.acc))

    def test_a_redirect_never_carries_the_key_elsewhere(self):
        self.reply(302, {}, Location=f"{self.url}/stolen")
        with self.assertRaises(AccuardApiError):
            self.acc.check({})
        self.assertEqual([s[1] for s in Fake.seen], ["/v1/check"])

    def test_a_local_server_is_not_reached_through_a_proxy(self):
        self.reply(200, {"entries": []})
        with mock.patch.dict(os.environ, {"http_proxy": "http://127.0.0.1:9", "no_proxy": ""}):
            self.assertEqual(Accuard(self.url, KEY, timeout=5).logs(), [])

    def test_server_errors_are_reported(self):
        self.reply(409, {"error": "already", "code": "ALREADY_RESOLVED"})
        with self.assertRaises(AccuardApiError) as caught:
            self.acc.approve(1, "me")
        self.assertEqual((caught.exception.status, caught.exception.code),
                         (409, "ALREADY_RESOLVED"))

    def test_a_broken_send_is_unknown_not_failed(self):
        Fake.reply = None
        with self.assertRaises(AccuardOutcomeUnknown):
            self.acc.send({})
        self.assertEqual(len(Fake.seen), 1, "a send must never be retried")
        self.reply(500, {"error": "Internal error."})
        with self.assertRaises(AccuardOutcomeUnknown):
            self.acc.send_approved(3)
        self.reply(200, b"not json")
        with self.assertRaises(AccuardOutcomeUnknown):
            self.acc.send({})

    def test_a_refused_connection_or_bad_request_is_a_plain_error(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        with self.assertRaises(AccuardConnectionError) as caught:
            Accuard(f"http://127.0.0.1:{port}", KEY).send({})
        self.assertNotIsInstance(caught.exception, AccuardOutcomeUnknown)
        self.reply(400, {"error": "bad"})
        with self.assertRaises(AccuardApiError):
            self.acc.send({})

    def test_an_answer_it_does_not_understand_is_never_a_yes(self):
        for raw in ({}, {"decision": "ALLOW"}, {"decision": True}, {"decision": None}):
            self.assertTrue(Decision(raw).blocked, raw)
        for raw in ({}, {"status": "ok"}, {"status": "sent"}):
            self.assertFalse(SendResult(raw).sent, raw)


if __name__ == "__main__":
    unittest.main()
