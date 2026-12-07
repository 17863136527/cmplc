import re
from collections.abc import Iterable

from sqlalchemy import func, select
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from models.entities import Certificate, Platform

DEFAULT_PLATFORMS: tuple[str, ...] = (
    "P1000",
    "P2000",
    "P3000",
    "P4000",
    "P4000L",
    "F3000",
    "F4000",
    "M2000",
    "M3000",
    "M4000/M5000",
    "M6000",
    "M7000",
    "M8000",
    "E8000",
)

# 历史平台名称映射（大小写不敏感）：兼容旧数据库与旧 .tcbackup 分享包
PLATFORM_ALIASES: dict[str, str] = {
    "M6000及以上": "M6000",
}
PLATFORM_ALIASES_LOWER: dict[str, str] = {k.lower(): v for k, v in PLATFORM_ALIASES.items()}

PLATFORM_SPLIT_RE = re.compile(r"[、,，]")

# 平台类型（固定三类，历史数据统一为「拖拉机」）
PLATFORM_TYPES: tuple[str, ...] = ("拖拉机", "收获机", "零部件")
DEFAULT_PLATFORM_TYPE = "拖拉机"


def validate_platform_type(raw_type: str | None) -> str:
    cleaned = (raw_type or "").strip() or DEFAULT_PLATFORM_TYPE
    if cleaned not in PLATFORM_TYPES:
        raise ValueError(f"平台类型“{cleaned}”不在可选范围内。")
    return cleaned


def canonical_platform_name(name: str | None) -> str:
    cleaned = (name or "").strip()
    if not cleaned:
        return ""
    return PLATFORM_ALIASES_LOWER.get(cleaned.lower(), cleaned)


def parse_platform_list(value: str | None) -> list[str]:
    if not value:
        return []
    result: list[str] = []
    seen_lower: set[str] = set()
    for part in PLATFORM_SPLIT_RE.split(value):
        canonical = canonical_platform_name(part)
        lowered = canonical.lower()
        if canonical and lowered not in seen_lower:
            seen_lower.add(lowered)
            result.append(canonical)
    return result


def normalize_platform_value(value: str | None) -> str | None:
    if value is None:
        return None
    lowered = value.lower()
    if not any(alias in lowered for alias in PLATFORM_ALIASES_LOWER):
        return value
    items = parse_platform_list(value)
    if not items:
        return "" if value == "" else None
    return "、".join(items)


def validate_new_platform_name(raw_name: str | None) -> str:
    name = (raw_name or "").strip()
    if not name:
        raise ValueError("请填写平台名称。")
    if len(name) > 64:
        raise ValueError("平台名称不能超过 64 个字符。")
    if PLATFORM_SPLIT_RE.search(name):
        raise ValueError("平台名称不能包含顿号或逗号。")
    if name.lower() in PLATFORM_ALIASES_LOWER:
        target = PLATFORM_ALIASES_LOWER[name.lower()]
        raise ValueError(f"“{name}”已更名为“{target}”，请直接使用“{target}”。")
    return name


def platform_dict(item: Platform, certificate_count: int = 0) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "sort_order": item.sort_order,
        "platform_type": item.platform_type,
        "certificate_count": certificate_count,
    }


async def platform_usage_counts(session: AsyncSession) -> dict[str, int]:
    counts: dict[str, int] = {}
    rows = await session.scalars(select(Certificate.platform).where(Certificate.platform.is_not(None)))
    for raw in rows:
        seen_in_cert: set[str] = set()
        for name in parse_platform_list(raw):
            key = name.lower()
            if key not in seen_in_cert:
                seen_in_cert.add(key)
                counts[key] = counts.get(key, 0) + 1
    return counts


async def list_platforms(session: AsyncSession) -> list[dict]:
    items = list(await session.scalars(select(Platform).order_by(Platform.sort_order, Platform.id)))
    counts = await platform_usage_counts(session)
    return [platform_dict(item, counts.get(item.name.lower(), 0)) for item in items]


def _platform_insert_ignore_statement(name: str, sort_order: int, dialect: str):
    if dialect == "sqlite":
        return sqlite_insert(Platform).values(name=name, sort_order=sort_order).on_conflict_do_nothing(
            index_elements=["name"]
        )
    if dialect == "mysql":
        return mysql_insert(Platform).values(name=name, sort_order=sort_order).on_duplicate_key_update(
            name=Platform.name
        )
    return None


async def ensure_platforms_exist(session: AsyncSession, names: Iterable[str]) -> list[Platform]:
    cleaned: list[str] = []
    seen_lower: set[str] = set()
    for raw in names:
        name = canonical_platform_name(raw)
        lowered = name.lower()
        if not name or len(name) > 64 or PLATFORM_SPLIT_RE.search(name) or lowered in seen_lower:
            continue
        seen_lower.add(lowered)
        cleaned.append(name)
    if not cleaned:
        return []
    existing_lower = {existing.lower() for existing in await session.scalars(select(Platform.name))}
    missing = [name for name in cleaned if name.lower() not in existing_lower]
    if not missing:
        return []
    max_order = await session.scalar(select(func.max(Platform.sort_order)))
    next_order = (max_order + 1) if max_order is not None else 0
    dialect = session.bind.dialect.name if session.bind is not None else ""
    created: list[Platform] = []
    for offset, name in enumerate(missing):
        stmt = _platform_insert_ignore_statement(name, next_order + offset, dialect)
        if stmt is not None:
            await session.execute(stmt)
        else:
            item = Platform(name=name, sort_order=next_order + offset)
            session.add(item)
            created.append(item)
    await session.flush()
    return created


def ensure_platforms_exist_sync(session: Session, names: Iterable[str]) -> list[Platform]:
    cleaned: list[str] = []
    seen_lower: set[str] = set()
    for raw in names:
        name = canonical_platform_name(raw)
        lowered = name.lower()
        if not name or len(name) > 64 or PLATFORM_SPLIT_RE.search(name) or lowered in seen_lower:
            continue
        seen_lower.add(lowered)
        cleaned.append(name)
    if not cleaned:
        return []
    existing_lower = {existing.lower() for existing in session.scalars(select(Platform.name))}
    missing = [name for name in cleaned if name.lower() not in existing_lower]
    if not missing:
        return []
    max_order = session.scalar(select(func.max(Platform.sort_order)))
    next_order = (max_order + 1) if max_order is not None else 0
    dialect = session.bind.dialect.name if session.bind is not None else ""
    created: list[Platform] = []
    for offset, name in enumerate(missing):
        stmt = _platform_insert_ignore_statement(name, next_order + offset, dialect)
        if stmt is not None:
            session.execute(stmt)
        else:
            item = Platform(name=name, sort_order=next_order + offset)
            session.add(item)
            created.append(item)
    session.flush()
    return created


async def create_platform(session: AsyncSession, raw_name: str | None, raw_type: str | None = None) -> dict:
    name = validate_new_platform_name(raw_name)
    platform_type = validate_platform_type(raw_type)
    existing = await session.scalar(select(Platform).where(func.lower(Platform.name) == name.lower()))
    if existing is not None:
        raise ValueError(f"平台“{existing.name}”已存在。")
    max_order = await session.scalar(select(func.max(Platform.sort_order)))
    next_order = (max_order + 1) if max_order is not None else 0
    item = Platform(name=name, sort_order=next_order, platform_type=platform_type)
    session.add(item)
    await session.flush()
    counts = await platform_usage_counts(session)
    return platform_dict(item, counts.get(item.name.lower(), 0))


async def delete_platform(session: AsyncSession, platform_id: int) -> None:
    item = await session.get(Platform, platform_id)
    if item is None:
        raise ValueError("平台不存在。")
    counts = await platform_usage_counts(session)
    used_count = counts.get(item.name.lower(), 0)
    if used_count > 0:
        raise ValueError(f"平台“{item.name}”下仍有 {used_count} 张证书，禁止删除。")
    await session.delete(item)
    await session.flush()
