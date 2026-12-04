import re

ROPS_COMPONENT_TYPE = "翻车保护结构(ROPS)"
_ROPS_CODE_WITH_DESC_RE = re.compile(r"^\s*CODE\s*(\d+)\s*(?:[（(][^）)]*[）)])?\s*$", re.IGNORECASE)


def normalize_rops_kind(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return value
    matched = _ROPS_CODE_WITH_DESC_RE.match(cleaned)
    if matched:
        return f"CODE {matched.group(1)}"
    return value
