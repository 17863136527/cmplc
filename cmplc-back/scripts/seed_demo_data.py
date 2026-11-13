"""本地演示假数据脚本：证书（覆盖全部 6 种类型）+ 整机关联 + 轮胎配对 + 年审记录 + 法规。

在 cmplc-back 目录执行：
    .venv/bin/python scripts/seed_demo_data.py              # 默认清空证书相关业务数据后重建
    .venv/bin/python scripts/seed_demo_data.py --keep       # 不清理，仅追加（证书编号重复会报错）

仅针对本地 SQLite 演示库（cmplc.db）使用，不要在生产环境执行。
"""
import argparse
import asyncio
import sys
from pathlib import Path

from sqlalchemy import delete, select

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from core.database import AsyncSessionLocal
from models.entities import (
    AnnualReviewRecord,
    Certificate,
    CertificateLink,
    CertificateType,
    Regulation,
    TirePairing,
)
from services.numbers import normalize_certificate_number

MANUFACTURER_LOVOL = "潍柴雷沃智慧农业科技股份有限公司"
MANUFACTURER_WEICHAI = "潍柴动力股份有限公司"

# (名称, 编号, 类型名, 字段补充 dict, 签/到期, 年审策略, sort_order)
CERTIFICATES = [
    # 俄罗斯CU认证（整机）
    ("P7000系列轮式拖拉机 俄罗斯CU认证", "CU-CN.MB02.B.12345", "俄罗斯CU认证",
     {"platform": "P7000", "manufacturer": MANUFACTURER_LOVOL, "model_type": "P7000", "model_variant": "P7040"},
     "2021-06-15", "2026-06-15", "inherit", 10),
    ("P8000系列轮式拖拉机 俄罗斯CU认证", "CU-CN.MB02.B.12346", "俄罗斯CU认证",
     {"platform": "P8000", "manufacturer": MANUFACTURER_LOVOL, "model_type": "P8000", "model_variant": "P8040"},
     "2022-03-10", "2027-03-10", "inherit", 11),
    ("ME504轮式拖拉机 俄罗斯CU认证", "CU-CN.MB02.B.12347", "俄罗斯CU认证",
     {"platform": "ME系列", "manufacturer": MANUFACTURER_LOVOL, "model_type": "ME", "model_variant": "ME504"},
     "2023-08-20", "2026-12-20", "inherit", 12),
    ("M1004轮式拖拉机 俄罗斯CU认证", "CU-CN.MB02.B.12348", "俄罗斯CU认证",
     {"platform": "M系列", "manufacturer": MANUFACTURER_LOVOL, "model_type": "M", "model_variant": "M1004"},
     "2024-11-05", "2027-11-05", "inherit", 13),
    # 欧盟emark认证（整机，model_type/model_variant 必填）
    ("P7000拖拉机 欧盟e-mark整机型式认证", "e24*167/2013*00001*00", "欧盟emark认证",
     {"platform": "P7000", "manufacturer": MANUFACTURER_LOVOL, "model_type": "T240", "model_variant": "T240-2WD"},
     "2023-05-12", "2027-05-12", "custom", 20),
    ("P8000拖拉机 欧盟e-mark整机型式认证", "e24*167/2013*00002*00", "欧盟emark认证",
     {"platform": "P8000", "manufacturer": MANUFACTURER_LOVOL, "model_type": "T300", "model_variant": "T300-4WD"},
     "2024-02-18", "2028-02-18", "inherit", 21),
    ("ME系列拖拉机 欧盟e-mark整机型式认证", "e24*167/2013*00003*00", "欧盟emark认证",
     {"platform": "ME系列", "manufacturer": MANUFACTURER_LOVOL, "model_type": "T260", "model_variant": "T260-4WD"},
     "2025-09-01", "2027-01-31", "inherit", 22),
    # 欧盟emark认证（零部件）
    ("轮胎14.9R24 e-mark认证", "e24*54/2014*8801*01", "欧盟emark认证",
     {"component_type": "轮胎", "tire_code": "14.9R24", "tire_ply_rating": "8PR", "manufacturer": MANUFACTURER_LOVOL},
     "2024-03-05", "2029-03-05", "inherit", 30),
    ("轮胎16.9R28 e-mark认证", "e24*54/2014*8801*02", "欧盟emark认证",
     {"component_type": "轮胎", "tire_code": "16.9R28", "tire_ply_rating": "8PR", "manufacturer": MANUFACTURER_LOVOL},
     "2024-03-05", "2029-03-05", "inherit", 31),
    ("前照灯 e-mark认证", "e24*76/2014*3301*01", "欧盟emark认证",
     {"component_type": "灯具", "component_detail": "前照灯", "manufacturer": MANUFACTURER_LOVOL},
     "2023-09-20", "2028-09-20", "inherit", 32),
    ("前挡风玻璃 e-mark认证", "e24*43/2014*2201*01", "欧盟emark认证",
     {"component_type": "玻璃", "component_detail": "前挡风玻璃", "manufacturer": MANUFACTURER_LOVOL},
     "2023-09-20", "2028-09-20", "inherit", 33),
    ("驾驶员座椅 e-mark认证", "e24*25/2014*1501*01", "欧盟emark认证",
     {"component_type": "座椅", "manufacturer": MANUFACTURER_LOVOL},
     "2024-01-15", "2029-01-15", "inherit", 34),
    ("后视镜 e-mark认证", "e24*46/2014*1701*01", "欧盟emark认证",
     {"component_type": "后视镜", "manufacturer": MANUFACTURER_LOVOL},
     "2024-01-15", "2029-01-15", "inherit", 35),
    ("WP4.1发动机 e-mark认证", "e24*97/2014*9001*01", "欧盟emark认证",
     {"component_type": "发动机", "manufacturer": MANUFACTURER_WEICHAI},
     "2024-06-10", "2029-06-10", "inherit", 36),
    # 欧洲CE认证（整机）
    ("P5000系列拖拉机 CE认证", "CE-2025-30101", "欧洲CE认证",
     {"platform": "P5000", "manufacturer": MANUFACTURER_LOVOL, "model_type": "P5000", "model_variant": "P5040"},
     "2025-04-01", "2030-04-01", "inherit", 40),
    ("TH系列拖拉机 CE认证", "CE-2025-30102", "欧洲CE认证",
     {"platform": "TH系列", "manufacturer": MANUFACTURER_LOVOL, "model_type": "TH", "model_variant": "TH604"},
     "2025-07-15", "2030-07-15", "inherit", 41),
    # ROPS OECD认证（rops_kind 必填）
    ("P7000拖拉机 驾驶室ROPS OECD认证", "OECD-ROPS-4-2502", "ROPS OECD认证",
     {"rops_kind": "CODE 4(驾驶室)", "platform": "P7000", "manufacturer": MANUFACTURER_LOVOL},
     "2025-03-20", "2028-03-20", "inherit", 50),
    ("M系列拖拉机 后置防翻架ROPS OECD认证", "OECD-ROPS-2-2500", "ROPS OECD认证",
     {"rops_kind": "CODE 2(后置防翻架)", "platform": "M系列", "manufacturer": MANUFACTURER_LOVOL},
     "2022-10-01", "2027-10-01", "inherit", 51),
    ("ME系列拖拉机 前置防翻架ROPS OECD认证", "OECD-ROPS-3-2501", "ROPS OECD认证",
     {"rops_kind": "CODE 3(前置防翻架)", "platform": "ME系列", "manufacturer": MANUFACTURER_LOVOL},
     "2024-06-01", "2026-12-01", "inherit", 52),
    # 发动机mar-1认证（零部件）
    ("WP4.1系列发动机 MAR-1认证", "MAR1-2024-8001", "发动机mar-1认证",
     {"component_type": "发动机", "manufacturer": MANUFACTURER_WEICHAI},
     "2024-01-10", "2029-01-10", "inherit", 60),
    ("WP6系列发动机 MAR-1认证", "MAR1-2024-8002", "发动机mar-1认证",
     {"component_type": "发动机", "manufacturer": MANUFACTURER_WEICHAI},
     "2024-06-25", "2029-06-25", "inherit", 61),
    # RPA4排放认证（整机）
    ("P7000系列拖拉机 RPA4排放认证", "RPA4-2025-101", "RPA4排放认证",
     {"platform": "P7000", "manufacturer": MANUFACTURER_LOVOL},
     "2025-02-10", "2027-02-10", "disabled", 70),
    ("P8000系列拖拉机 RPA4排放认证", "RPA4-2025-102", "RPA4排放认证",
     {"platform": "P8000", "manufacturer": MANUFACTURER_LOVOL},
     "2025-05-18", "2027-05-18", "inherit", 71),
]

# (整机证书编号, 部件证书编号列表)
LINKS = [
    ("e24*167/2013*00001*00", ["e24*54/2014*8801*01", "e24*76/2014*3301*01",
                               "e24*43/2014*2201*01", "e24*25/2014*1501*01",
                               "e24*46/2014*1701*01"]),
    ("e24*167/2013*00002*00", ["e24*54/2014*8801*02", "e24*97/2014*9001*01"]),
]

# (轮胎证书编号, 配对轮胎证书编号)
PAIRINGS = [("e24*54/2014*8801*01", "e24*54/2014*8801*02")]

# (证书编号, [(应审日期, 完成日期, 备注), ...])；已完成的年审记录会推动下次应审日期
REVIEWS = [
    ("CU-CN.MB02.B.12345", [
        ("2022-06-15", "2022-06-10", "年度例行审核"),
        ("2023-06-15", "2023-06-12", "年度例行审核"),
        ("2024-06-15", "2024-06-08", "年度例行审核"),
        ("2025-06-15", "2025-06-14", "年度例行审核"),
    ]),
    ("CU-CN.MB02.B.12346", [
        ("2023-03-10", "2023-03-06", "年度例行审核"),
        ("2024-03-10", "2024-03-09", "年度例行审核"),
        ("2025-03-10", "2025-03-11", "年度例行审核"),
        ("2026-03-10", "2026-03-08", "年度例行审核"),
    ]),
    ("CU-CN.MB02.B.12347", [
        ("2024-08-20", "2024-08-18", "年度例行审核"),
        ("2025-08-20", "2025-08-22", "年度例行审核"),
        ("2026-08-20", "2026-08-19", "年度例行审核"),
    ]),
]

# 补充法规（按标题去重，不清理已有数据）
REGULATIONS = [
    ("欧盟非道路移动机械排放法规 (EU) 2016/1628", "欧盟", "排放法规",
     "覆盖56kW~560kW非道路移动机械的排放阶段V限值与耐久要求。"),
    ("欧亚经济联盟农业机械技术法规 ТР ТС 031/2012", "俄罗斯", "技术法规",
     "拖拉机及农业机械进入欧亚经济联盟市场的强制性认证依据。"),
    ("OECD 农业拖拉机驾驶室与防翻架试验规程", "国际", "安全标准",
     "ROPS（防翻保护结构）试验与认证的标准规程，Code 2~7 覆盖不同结构形式。"),
    ("欧盟车辆型式批准框架法规 (EU) 2018/858", "欧盟", "型式批准",
     "整车型式批准（WVTA）的框架法规，e-mark 整机认证的上位法规。"),
    ("俄罗斯CU-TR认证制度说明", "俄罗斯", "认证制度",
     "EAC/CU-TR 符合性声明与合格证书的申请及监督要求。"),
]


async def seed(keep_existing: bool) -> None:
    async with AsyncSessionLocal() as session:
        types = {item.name: item for item in (await session.scalars(select(CertificateType)))}
        missing = [name for name in {row[2] for row in CERTIFICATES} if name not in types]
        if missing:
            raise SystemExit(f"证书类型缺失（先启动后端完成初始化 seed）：{missing}")

        # 俄罗斯CU 类型启用年审（其余类型维持未启用，年审演示靠 custom 策略证书）
        cu = types["俄罗斯CU认证"]
        cu.annual_review_enabled = True
        cu.annual_review_interval_months = 12
        cu.annual_review_reminder_days = 90

        if not keep_existing:
            await session.execute(delete(Certificate))  # 外键级联清理 links/pairings/reviews

        # 证书
        cert_ids: dict[str, int] = {}
        for name, number, type_name, extra, issue, expiry, policy, sort_order in CERTIFICATES:
            item = Certificate(
                name=name,
                number=number,
                normalized_number=normalize_certificate_number(number),
                type_id=types[type_name].id,
                category="零部件证书" if extra.get("component_type") else "整机证书",
                issue_date=issue,
                expiry_date=expiry,
                annual_review_policy=policy,
                sort_order=sort_order,
                notes="本地演示假数据",
                **extra,
            )
            session.add(item)
        await session.flush()
        for item in await session.scalars(select(Certificate)):
            cert_ids[item.number] = item.id

        # 整机-部件关联
        for whole_number, part_numbers in LINKS:
            for part_number in part_numbers:
                session.add(CertificateLink(
                    whole_certificate_id=cert_ids[whole_number],
                    component_certificate_id=cert_ids[part_number],
                ))

        # 轮胎配对
        for tire_a, tire_b in PAIRINGS:
            session.add(TirePairing(
                tire_certificate_id=cert_ids[tire_a],
                paired_tire_certificate_id=cert_ids[tire_b],
            ))

        # 年审记录
        for number, rows in REVIEWS:
            for due, done, note in rows:
                session.add(AnnualReviewRecord(
                    certificate_id=cert_ids[number],
                    scheduled_due_date=due,
                    completed_date=done,
                    notes=note,
                ))

        # 法规（按标题去重补充）
        existing_titles = {item.title for item in (await session.scalars(select(Regulation)))}
        sort_order = max([item.sort_order for item in (await session.scalars(select(Regulation)))] or [0]) + 1
        for title, region, category, description in REGULATIONS:
            if title in existing_titles:
                continue
            session.add(Regulation(
                title=title, region=region, category=category,
                description=description, sort_order=sort_order,
            ))
            sort_order += 1

        await session.commit()
        print(f"完成：证书 {len(CERTIFICATES)} 条（含关联 {sum(len(p) for _, p in LINKS)} 条、轮胎配对 {len(PAIRINGS)} 条、年审 {sum(len(r) for _, r in REVIEWS)} 条），法规补充 {len(REGULATIONS)} 条")


def main() -> None:
    parser = argparse.ArgumentParser(description="本地演示假数据脚本")
    parser.add_argument("--keep", action="store_true", help="不清理已有证书数据，仅追加")
    args = parser.parse_args()
    if not args.keep:
        print("将清空 certificates 相关业务数据（证书/关联/配对/年审），法规保留。")
    asyncio.run(seed(args.keep))


if __name__ == "__main__":
    main()
