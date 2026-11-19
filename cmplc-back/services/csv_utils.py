import csv
import io
import re
from datetime import date


def csv_cell(value: str) -> str:
    text = value or ""
    formula_candidate = re.sub(r"^[\s\x00-\x1f\x7f\ufeff]+", "", text)
    if formula_candidate.startswith(("=", "+", "-", "@")) or re.match(r"^[\x00-\x1f\x7f]", text):
        text = "'" + text
    if any(character in text for character in ",\"\r\n"):
        return '"' + text.replace('"', '""') + '"'
    return text


def csv_row(cells: list[str]) -> str:
    return ",".join(csv_cell(cell) for cell in cells)


def csv_bytes(lines: list[str]) -> bytes:
    return b"\xef\xbb\xbf" + ("\n".join(lines) + "\n").encode("utf-8")


def sanitize_stem(value: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', "_", value).strip().strip(".")
    return cleaned or "export"


def expiry_status(expiry_date: str | None, reminder_days: int) -> tuple[str, str]:
    if not expiry_date:
        return "长期有效", ""
    try:
        expiry = date.fromisoformat(expiry_date)
    except ValueError:
        return "日期无效", ""
    days_left = (expiry - date.today()).days
    if days_left < 0:
        label = f"已过期 {abs(days_left)} 天"
    elif days_left <= reminder_days:
        label = f"临期剩 {days_left} 天"
    else:
        label = f"正常剩 {days_left} 天"
    return label, str(days_left)


def read_csv_text(raw: bytes) -> str:
    text = raw.decode("utf-8-sig")
    return text
