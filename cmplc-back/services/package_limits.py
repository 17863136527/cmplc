import io
import struct
import zipfile

from core.config import settings


class PackageLimitError(ValueError):
    pass


def check_directory_budget(raw: bytes) -> None:
    # Count central-directory headers before ZipFile allocates a ZipInfo per entry.
    end = raw.rfind(b"PK\x05\x06", max(0, len(raw) - 65557))
    if end < 0 or end + 22 > len(raw):
        raise ValueError("分享包缺少有效的 ZIP 目录。")
    _, disk, directory_disk, disk_entries, entries, size, _, comment_size = struct.unpack_from("<4s4H2LH", raw, end)
    if disk or directory_disk or disk_entries != entries or end + 22 + comment_size > len(raw):
        raise ValueError("分享包 ZIP 目录格式错误。")
    if entries > settings.PACKAGE_MAX_ENTRIES:
        raise PackageLimitError("分享包条目数量超过限制。")
    position = end - size
    if position < 0:
        raise ValueError("分享包 ZIP 目录大小错误。")
    count = 0
    while position < end:
        if position + 46 > end or raw[position:position + 4] != b"PK\x01\x02":
            raise ValueError("分享包 ZIP 条目格式错误。")
        name_size, extra_size, entry_comment_size = struct.unpack_from("<HHH", raw, position + 28)
        position += 46 + name_size + extra_size + entry_comment_size
        count += 1
        if count > settings.PACKAGE_MAX_ENTRIES:
            raise PackageLimitError("分享包条目数量超过限制。")
    if position != end or count != entries:
        raise ValueError("分享包 ZIP 条目数量或大小不一致。")


class PackageReader:
    def __init__(self, raw: bytes):
        if len(raw) > settings.PACKAGE_MAX_UPLOAD_BYTES:
            raise PackageLimitError("分享包压缩体积超过限制。")
        check_directory_budget(raw)
        self.archive = zipfile.ZipFile(io.BytesIO(raw))
        self.expanded = 0
        try:
            entries = self.archive.infolist()
            if len(entries) > settings.PACKAGE_MAX_ENTRIES:
                raise PackageLimitError("分享包条目数量超过限制。")
            if len({item.filename for item in entries}) != len(entries):
                raise ValueError("分享包含有重复 ZIP 条目。")
            total = 0
            for item in entries:
                limit = self._entry_limit(item.filename)
                if item.file_size > limit:
                    raise PackageLimitError(f"分享包条目展开大小超过限制: {item.filename}")
                if item.flag_bits & 1:
                    raise ValueError("分享包不支持加密 ZIP 条目。")
                total += item.file_size
            if total > settings.PACKAGE_MAX_EXPANDED_BYTES:
                raise PackageLimitError("分享包累计展开大小超过限制。")
        except Exception:
            self.archive.close()
            raise

    def _entry_limit(self, name: str) -> int:
        if name == "manifest.json":
            return min(settings.PACKAGE_MAX_MANIFEST_BYTES, settings.PACKAGE_MAX_ENTRY_BYTES)
        return settings.PACKAGE_MAX_ENTRY_BYTES

    def read(self, name: str) -> bytes:
        limit = self._entry_limit(name)
        result = bytearray()
        with self.archive.open(name) as source:
            while True:
                remaining = min(limit - len(result), settings.PACKAGE_MAX_EXPANDED_BYTES - self.expanded)
                chunk = source.read(min(64 * 1024, remaining + 1))
                if not chunk:
                    break
                if len(chunk) > remaining:
                    raise PackageLimitError(f"分享包实际解压超过预算: {name}")
                result.extend(chunk)
                self.expanded += len(chunk)
        return bytes(result)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.archive.close()
