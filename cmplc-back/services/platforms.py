import re
from collections.abc import Iterable

from sqlalchemy import func, select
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

# 历史平台名称映射：兼容旧数据库与旧 .tcbackup 分享包
PLATFORM_ALIASES: dict[str, str] = {
    "M6000及以上": "M6000",
}

PLATFORM_SPLIT_RE = re.compile(r"[、,，]")


def canonical_platform_name(name: str | None) -> str:
    cleaned = (name or "").strip()
    if not cleaned:
        return ""
    return PLATFORM_ALIASES.get(cleaned, cleaned)


def parse_platform_list(value: str | None) -> list[str]:
    if not value:
        return []
    result: list[str] = []
    seen: set[str] = set()
    for part in PLATFORM_SPLIT_RE.split(value):
        canonical = canonical_platform_name(part)
        if canonical and canonical not in seen:
            seen.add(canonical)
            result.append(canonical)
    return result


def normalize_platform_value(value: str | None) -> str | None:
    if value is None:
        return None
    if not any(alias in value for alias in PLATFORM_ALIASES):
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
    if name in PLATFORM_ALIASES:
        target = PLATFORM_ALIASES[name]
        raise ValueError(f"“{name}”已更名为“{target}”，请直接使用“{target}”。")
    return name


def platform_dict(item: Platform, certificate_count: int = 0) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "sort_order": item.sort_order,
        "certificate_count": certificate_count,
    }


async def platform_usage_counts(session: AsyncSession) -> dict[str, int]:
    counts: dict[str, int] = {}
    rows = await session.scalars(select(Certificate.platform).where(Certificate.platform.is_not(None)))
    for raw in rows:
        for name in parse_platform_list(raw):
            counts[name] = counts.get(name, 0) + 1
    return counts


async def list_platforms(session: AsyncSession) -> list[dict]:
    items = list(await session.scalars(select(Platform).order_by(Platform.sort_order, Platform.id)))
    counts = await platform_usage_counts(session)
    return [platform_dict(item, counts.get(item.name, 0)) for item in items]


async def ensure_platforms_exist(session: AsyncSession, names: Iterable[str]) -> list[Platform]:
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in names:
        name = canonical_platform_name(raw)
        if not name or len(name) > 64 or PLATFORM_SPLIT_RE.search(name) or name in seen:
            continue
        seen.add(name)
        cleaned.append(name)
    if not cleaned:
        return []
    existing_names = set(await session.scalars(select(Platform.name).where(Platform.name.in_(cleaned))))
    missing = [name for name in cleaned if name not in existing_names]
    if not missing:
        return []
    max_order = await session.scalar(select(func.max(Platform.sort_order)))
    next_order = (max_order + 1) if max_order is not None else 0
    created: list[Platform] = []
    for offset, name in enumerate(missing):
        item = Platform(name=name, sort_order=next_order + offset)
        session.add(item)
        created.append(item)
    await session.flush()
    return created


def ensure_platforms_exist_sync(session: Session, names: Iterable[str]) -> list[Platform]:
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in names:
        name = canonical_platform_name(raw)
        if not name or len(name) > 64 or PLATFORM_SPLIT_RE.search(name) or name in seen:
            continue
        seen.add(name)
        cleaned.append(name)
    if not cleaned:
        return []
    existing_names = set(session.scalars(select(Platform.name).where(Platform.name.in_(cleaned))))
    missing = [name for name in cleaned if name not in existing_names]
    if not missing:
        return []
    max_order = session.scalar(select(func.max(Platform.sort_order)))
    next_order = (max_order + 1) if max_order is not None else 0
    created: list[Platform] = []
    for offset, name in enumerate(missing):
        item = Platform(name=name, sort_order=next_order + offset)
        session.add(item)
        created.append(item)
    session.flush()
    return created


async def create_platform(session: AsyncSession, raw_name: str | None) -> dict:
    name = validate_new_platform_name(raw_name)
    existing = await session.scalar(select(Platform).where(Platform.name == name))
    if existing is not None:
        raise ValueError(f"平台“{name}”已存在。")
    max_order = await session.scalar(select(func.max(Platform.sort_order)))
    next_order = (max_order + 1) if max_order is not None else 0
    item = Platform(name=name, sort_order=next_order)
    session.add(item)
    await session.flush()
    counts = await platform_usage_counts(session)
    return platform_dict(item, counts.get(item.name, 0))


async def delete_platform(session: AsyncSession, platform_id: int) -> None:
    item = await session.get(Platform, platform_id)
    if item is None:
        raise ValueError("平台不存在。")
    counts = await platform_usage_counts(session)
    used_count = counts.get(item.name, 0)
    if used_count > 0:
        raise ValueError(f"平台“{item.name}”下仍有 {used_count} 张证书，禁止删除。")
    await session.delete(item)
    await session.flush()
