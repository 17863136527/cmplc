"""把 e-mark 名称变体类型合并回“欧盟emark认证”，并可选回填被清空的字段。

背景：上线后类型按名称字符串识别，便携版数据里出现过的“欧盟e-mark认证”“E-mark认证”等
变体被当成独立类型；编辑这些类型下的证书时，前端会清空 e-mark 专用字段并把分类改成
“整车认证”。本脚本负责：把变体类型下的证书全部归入目标类型、删除变体类型，并可选
按标准化编号从便携版库或分享包回填被清空的字段。

在 cmplc-back 目录执行，且 DATABASE_URL 已指向目标环境：

    python scripts/merge_emark_types.py --dry-run
    python scripts/merge_emark_types.py
    python scripts/merge_emark_types.py --source-db /path/fagui.db --dry-run
    python scripts/merge_emark_types.py --source-package /path/xxx.tcbackup --dry-run
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
import zipfile
from pathlib import Path

from sqlalchemy import create_engine, func, select, update
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from core.migrations import get_sync_database_url, run_migrations  # noqa: E402
from models.entities import Certificate, CertificateType  # noqa: E402
from services.numbers import normalize_certificate_number, similarity_key  # noqa: E402
from services.records import EMARK_KIND, EMARK_TYPE  # noqa: E402

# e-mark 专用字段：曾被编辑表单清空，可从便携版库按编号回填
EMARK_FIELDS = [
    "manufacturer",
    "component_type",
    "component_detail",
    "model_type",
    "model_variant",
    "rops_kind",
    "tire_code",
    "tire_ply_rating",
]

DEFAULT_VARIANT_NAMES = ["欧盟e-mark认证", "欧盟E-MARK认证", "E-mark认证", "E-MARK认证", "emark认证"]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target-name", default=EMARK_TYPE, help="合并目标类型名称，默认“欧盟emark认证”")
    parser.add_argument("--variant-names", nargs="+", default=DEFAULT_VARIANT_NAMES, help="要合并的变体类型名称列表")
    parser.add_argument("--source-db", type=Path, default=None, help="便携版 fagui.db，用于回填被清空的 e-mark 字段")
    parser.add_argument("--source-package", type=Path, default=None, help="分享包 .tcbackup（含 manifest.json），用于回填被清空的 e-mark 字段")
    parser.add_argument("--dry-run", action="store_true", help="只打印报告，不写入数据库")
    args = parser.parse_args()
    run_migrations()
    engine = create_engine(get_sync_database_url())
    with Session(engine) as session:
        target = session.scalar(select(CertificateType).where(CertificateType.name == args.target_name))
        if target is None:
            target = CertificateType(
                name=args.target_name,
                kind=EMARK_KIND,
                default_validity_months=None,
                reminder_days=90,
                annual_review_enabled=False,
                annual_review_interval_months=12,
                annual_review_reminder_days=90,
            )
            session.add(target)
            session.flush()
            print(f"已创建目标类型: {args.target_name} (id={target.id})")
        if not target.kind:
            print(f"目标类型“{target.name}”缺少 e-mark 标记，将置为 emark")
            if not args.dry_run:
                target.kind = EMARK_KIND

        if args.dry_run:
            print("全部证书类型概览：")
            for item in session.scalars(select(CertificateType).order_by(CertificateType.id)):
                cnt = session.scalar(select(func.count()).select_from(Certificate).where(Certificate.type_id == item.id)) or 0
                print(f"  id={item.id} name={item.name!r} kind={item.kind!r} 证书 {cnt} 张")

        # MySQL 默认校对规则大小写不敏感，同一行可能同时匹配多个变体名；
        # 用 IN 一次查出所有匹配行并按 id 去重，避免重复计数和“只差大小写”的行被遮蔽。
        moved = 0
        seen_type_ids: set[int] = set()
        variants = session.scalars(
            select(CertificateType).where(CertificateType.name.in_(args.variant_names))
        ).all()
        for variant in variants:
            if variant.id == target.id or variant.id in seen_type_ids:
                continue
            seen_type_ids.add(variant.id)
            count = session.scalar(select(func.count()).select_from(Certificate).where(Certificate.type_id == variant.id)) or 0
            print(f"类型“{variant.name}”(id={variant.id}) 下证书 {count} 张 -> 归入“{target.name}”(id={target.id})")
            if args.dry_run:
                moved += count
                continue
            if count:
                session.execute(update(Certificate).where(Certificate.type_id == variant.id).values(type_id=target.id))
                moved += count
            session.delete(variant)

        restored = 0
        source_rows: dict = {}
        # 模糊索引：忽略分隔符（含 *）后的编号 -> 源记录列表，用于弥补线上编号被改写过分隔符的情况
        sim_rows: dict[str, list] = {}
        if args.source_db:
            if not args.source_db.is_file():
                print(f"未找到源库: {args.source_db}")
            else:
                source = sqlite3.connect(args.source_db)
                source.row_factory = sqlite3.Row
                for row in source.execute("SELECT * FROM certificates"):
                    number = row["number"]
                    source_rows[normalize_certificate_number(number)] = row
                    sim_rows.setdefault(similarity_key(number).replace("*", ""), []).append(row)
        if args.source_package:
            if not args.source_package.is_file():
                print(f"未找到分享包: {args.source_package}")
            else:
                with zipfile.ZipFile(args.source_package) as archive:
                    manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
                for payload in manifest.get("certificates") or []:
                    number = payload.get("number") or ""
                    if not number:
                        continue
                    source_rows[normalize_certificate_number(number)] = payload
                    sim_rows.setdefault(similarity_key(number).replace("*", ""), []).append(payload)

        matched_numbers: set[str] = set()
        if source_rows:
            for item in session.scalars(select(Certificate).where(Certificate.type_id == target.id)):
                row = source_rows.get(item.normalized_number)
                if row is None:
                    candidates = sim_rows.get(similarity_key(item.number).replace("*", "")) or []
                    if len(candidates) == 1:
                        row = candidates[0]
                if row is None:
                    continue
                matched_numbers.add(item.normalized_number)
                keys = set(row.keys())
                changed = []
                for field in EMARK_FIELDS:
                    if field not in keys:
                        continue
                    value = row[field]
                    if value in (None, ""):
                        continue
                    if getattr(item, field) in (None, ""):
                        if not args.dry_run:
                            setattr(item, field, value)
                        changed.append(field)
                # 分类回填：仅当线上分类是误置的通用默认“整车认证”，且源库是 e-mark 专有分类时才回填
                if item.category == "整车认证" and row["category"] in {"整机证书", "零部件证书"}:
                    if not args.dry_run:
                        item.category = row["category"]
                    changed.append("category")
                if changed:
                    restored += 1
                    print(f"{'待' if args.dry_run else ''}回填 {item.name} / {item.number}: {', '.join(changed)}")

            unmatched = []
            for item in session.scalars(select(Certificate).where(Certificate.type_id == target.id)):
                if item.normalized_number in matched_numbers:
                    continue
                problems = []
                if not item.manufacturer:
                    problems.append("manufacturer 空")
                if not item.component_type:
                    problems.append("component_type 空")
                if item.category == "整车认证":
                    problems.append("category=整车认证")
                if problems:
                    unmatched.append(f"{item.name} / {item.number}（{', '.join(problems)}）")
            if unmatched:
                print("以下证书在源包中未匹配到编号（需人工核对）：")
                for line in unmatched:
                    print(f"  {line}")

        if args.dry_run:
            print(f"DRY-RUN：以上变更未写入。共 {moved} 张证书待归入“{target.name}”，{restored} 张待回填。")
            return
        session.commit()
        print(f"合并完成：{moved} 张证书已归入“{target.name}”，回填 {restored} 张。")


if __name__ == "__main__":
    main()
