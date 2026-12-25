"""The real server process."""

from __future__ import annotations

import os
import signal
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest


@pytest.mark.skipif(sys.platform == "win32", reason="Windows ends the process at once")
def test_an_unfinished_request_does_not_keep_the_server_alive(tmp_path: Path) -> None:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = subprocess.Popen(
        [sys.executable, "-m", "engimcp_cli.main", "start", "--port", str(port)],
        env={**os.environ, "ENGIMCP_HOME": str(tmp_path)}, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/health").close()
                break
            except OSError:
                time.sleep(0.2)
        token = (tmp_path / "api_token").read_text().strip()
        with socket.create_connection(("127.0.0.1", port)) as client:
            client.sendall(f"POST /api/projects HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
                           f"Authorization: Bearer {token}\r\n"
                           "Content-Length: 50\r\n\r\n{".encode())
            time.sleep(0.5)
            server.send_signal(signal.SIGTERM)
            server.wait(12)
    finally:
        server.kill()
