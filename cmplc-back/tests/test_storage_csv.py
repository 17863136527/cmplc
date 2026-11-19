import csv
import io
import os
import subprocess
from pathlib import Path

import pytest

from core.config import settings
from services.csv_utils import csv_bytes, csv_row
from services.storage import Storage


@pytest.mark.parametrize("text", ["=1+1", "+SUM(A1)", "-2", "@cmd", "  =1", "\tvalue", "\r=1", "\n=1", "\x00=1", " \x01@cmd", "\ufeff=1"])
def test_csv_formula_and_control_prefixes_are_literal(text):
    row = next(csv.reader(io.StringIO(csv_row([text]))))
    assert row == ["'" + text]


def test_csv_normal_text_round_trips():
    cells = ["中文", '含,逗号和"引号"', "正文\n第二行", "ordinary"]
    raw = csv_bytes([csv_row(cells)])
    assert raw.startswith(b"\xef\xbb\xbf")
    assert next(csv.reader(io.StringIO(raw.decode("utf-8-sig")))) == cells


def test_local_storage_rejects_symlink_escape(monkeypatch, tmp_path):
    root = tmp_path / "storage"
    outside = tmp_path / "outside"
    root.mkdir()
    outside.mkdir()
    key = "objects/" + "a" * 32 + ".pdf"
    sentinel = outside / ("a" * 32 + ".pdf")
    sentinel.write_bytes(b"sentinel")
    try:
        (root / "objects").symlink_to(outside, target_is_directory=True)
    except OSError as error:
        if os.name != "nt":
            raise
        result = subprocess.run(["cmd", "/c", "mklink", "/J", str(root / "objects"), str(outside)], capture_output=True)
        if result.returncode:
            pytest.skip(f"OS cannot create a test link: {error}")
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(root))
    local_storage = Storage()
    for operation in (local_storage.get, local_storage.delete):
        with pytest.raises(ValueError):
            operation(key)
    with pytest.raises(ValueError):
        local_storage.put("file.pdf", b"bad")
    assert sentinel.read_bytes() == b"sentinel"


def test_valid_local_storage_lifecycle(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "")
    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(tmp_path / "storage"))
    local_storage = Storage()
    key = local_storage.put("资料.pdf", b"data")
    assert local_storage.get(key) == b"data"
    assert (Path(settings.LOCAL_STORAGE_DIR) / key).is_file()
    local_storage.delete(key)
    with pytest.raises(FileNotFoundError):
        local_storage.get(key)
