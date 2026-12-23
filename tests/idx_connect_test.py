"""Offline tests for the staging-only credential handoff."""

import gzip
from io import StringIO
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch
import zlib


setup = runpy.run_path(str(Path(__file__).resolve().parents[1] / "deploy/idx/connect.py"))
fixture = b"fictional-token-for-private-tests"
fields = setup["FIELDS"] - {"ListOfficeEmail"}
schema = (
    '<edmx:Edmx xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx">'
    '<edmx:DataServices><Schema xmlns="http://docs.oasis-open.org/odata/ns/edm">'
    '<EntityType Name="Property">'
    + "".join(f'<Property Name="{name}"/>' for name in fields)
    + '</EntityType></Schema></edmx:DataServices></edmx:Edmx>'
).encode()


class ConnectionTest(unittest.TestCase):
    def setUp(self):
        conn = patch("http.client.HTTPSConnection")
        self.addCleanup(conn.stop)
        self.https = conn.start()
        self.conn = self.https.return_value
        self.response = self.conn.getresponse.return_value
        self.response.status = 200
        self.response.getheader.return_value = "gzip"
        self.response.read.return_value = gzip.compress(schema)

    def test_metadata_only(self):
        self.assertEqual(setup["check_metadata"](fixture), ["ListOfficeEmail"])
        self.assertEqual(self.https.call_args.args, ("api.mlsgrid.com",))
        self.conn.request.assert_called_once_with(
            "GET", "/v2/$metadata?$filter=OriginatingSystemName%20eq%20%27somo%27",
            headers={"Authorization": b"Bearer " + fixture,
                     "Accept": "application/xml", "Accept-Encoding": "gzip, deflate"},
        )
        self.conn.close.assert_called_once()

    def test_no_retry_redirect_or_provider_error_text(self):
        for code in [301, 307, 401, 403, 429, 500]:
            self.response.status = code
            with self.assertRaises(setup["SetupError"]) as exc:
                setup["check_metadata"](fixture)
            self.assertNotIn(fixture.decode(), str(exc.exception))
        self.assertEqual(self.conn.request.call_count, 6)
        self.response.read.assert_not_called()

    def test_encodings_and_invalid_schemas(self):
        for zipped, encoding in ((schema, ""), (zlib.compress(schema), "deflate")):
            self.assertEqual(setup["parse_schema"](zipped, encoding), ["ListOfficeEmail"])
        for invalid in [b"<html/>", b"<Edmx/>", b"<!DOCTYPE x>" + schema, b"<Edmx>\x00</Edmx>"]:
            with self.assertRaises(setup["SetupError"]):
                setup["parse_schema"](invalid, "")

    def test_rejects_non_tokens_and_header_injection(self):
        self.assertEqual(setup["token_bytes"](b"Bearer " + fixture), fixture)
        for bad in [b"", b"short", fixture + b"\r\nTest: one", b"https://example.org/", b"a b c"]:
            with self.assertRaises(setup["SetupError"]):
                setup["check_metadata"](bad)
        self.conn.request.assert_not_called()

    def test_never_overwrites_or_writes_on_failed_check(self):
        with tempfile.TemporaryDirectory() as folder, patch("sys.stdin.isatty", return_value=True), \
                patch("sys.stderr.isatty", return_value=True), patch("getpass.getpass", return_value=fixture.decode()), \
                patch("sys.stdout", new_callable=StringIO) as output, \
                patch.dict(setup["connect"].__globals__, credential=lambda a, v: b"sealed" if a == "encrypt" else fixture):
            directory = Path(folder)
            target = directory / setup["FILE"]
            self.response.status = 403
            with self.assertRaises(setup["SetupError"]):
                setup["connect"](directory)
            self.assertEqual(list(directory.iterdir()), [])
            self.response.status = 200
            setup["connect"](directory)
            self.assertEqual(target.read_bytes(), b"sealed")
            self.assertEqual(target.stat().st_mode & 0o777, 0o600)
            self.assertNotIn(fixture.decode(), output.getvalue())
            with self.assertRaises(setup["SetupError"]):
                setup["connect"](directory)
            self.assertEqual(setup["connect"](directory, True), ["ListOfficeEmail"])
            self.assertEqual(self.conn.request.call_count, 3)
