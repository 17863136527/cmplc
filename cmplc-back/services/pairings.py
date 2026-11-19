from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from models.entities import TirePairing, TirePairingLock


def pairing_lock_statement():
    # An actual UPDATE acquires a transaction-scoped lock in both SQLite and MySQL.
    return update(TirePairingLock).where(TirePairingLock.id == 1).values(version=1 - TirePairingLock.version)


async def lock_pairings(session: AsyncSession) -> None:
    result = await session.execute(pairing_lock_statement())
    if result.rowcount != 1:
        raise RuntimeError("轮胎配对锁未初始化，请先运行数据库迁移。")


def validate_pairings(pairs: list[tuple[int, int]]) -> list[tuple[int, int]]:
    occupied = set()
    unique = []
    seen = set()
    for left, right in pairs:
        canonical = tuple(sorted((left, right)))
        if canonical in seen:
            continue
        if left == right or left in occupied or right in occupied:
            raise ValueError(f"轮胎配对存在自配对或多重占用: {left}—{right}")
        occupied.update((left, right))
        seen.add(canonical)
        unique.append((left, right))
    return unique


def merge_pairings(existing: list[TirePairing], pairs: list[tuple[int, int]]) -> tuple[list[TirePairing], list[str]]:
    known = {tuple(sorted((item.tire_certificate_id, item.paired_tire_certificate_id))) for item in existing}
    occupied = {endpoint for pair in known for endpoint in pair}
    additions = []
    skipped = []
    for left, right in validate_pairings(pairs):
        canonical = tuple(sorted((left, right)))
        if canonical in known:
            continue
        if left in occupied or right in occupied:
            skipped.append(f"保留目标库已有轮胎配对，跳过: {left}—{right}")
            continue
        additions.append(TirePairing(tire_certificate_id=left, paired_tire_certificate_id=right))
        occupied.update((left, right))
        known.add(canonical)
    return additions, skipped


async def import_pairings(session: AsyncSession, pairs: list[tuple[int, int]]) -> list[str]:
    await lock_pairings(session)
    # FOR UPDATE uses current reads under MySQL's default REPEATABLE READ isolation.
    existing = list(await session.scalars(select(TirePairing).with_for_update()))
    additions, skipped = merge_pairings(existing, pairs)
    session.add_all(additions)
    await session.flush()
    return skipped


def import_pairings_sync(session: Session, pairs: list[tuple[int, int]]) -> list[str]:
    if session.execute(pairing_lock_statement()).rowcount != 1:
        raise RuntimeError("轮胎配对锁未初始化，请先运行数据库迁移。")
    existing = list(session.scalars(select(TirePairing).with_for_update()))
    additions, skipped = merge_pairings(existing, pairs)
    session.add_all(additions)
    session.flush()
    return skipped
