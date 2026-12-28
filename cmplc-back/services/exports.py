import io
import zipfile
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from models.entities import Certificate, CertificateLink, TirePairing
from services.csv_utils import csv_row, csv_bytes, sanitize_stem
from services.classification import is_whole_certificate
from services.csv_utils import expiry_status
from services.storage import storage
from services.attachments import load_attachments, require_attachment


def _join(items: list[str]) -> str:
    return "；".join(item for item in items if item)


async def relation_csv(session: AsyncSession, certificate_id: int) -> tuple[str, bytes]:
    certificates = {
        item.id: item
        for item in await session.scalars(select(Certificate).options(selectinload(Certificate.certificate_type)))
    }
    selected = certificates.get(certificate_id)
    if selected is None:
        raise ValueError("证书不存在。")
    links = list(await session.scalars(select(CertificateLink)))
    lines = [
        csv_row(["关系方向", "整机/整车证书名称", "整机/整车证书编号", "零部件证书名称", "零部件证书编号", "零部件类型", "厂家", "平台", "附件文件名"])
    ]
    if is_whole_certificate(selected):
        pairs = [
            (selected, certificates.get(link.component_certificate_id), "下属零部件")
            for link in links
            if link.whole_certificate_id == certificate_id
        ]
    else:
        pairs = [
            (certificates.get(link.whole_certificate_id), selected, "归属整机/整车")
            for link in links
            if link.component_certificate_id == certificate_id
        ]
    for whole, component, direction in pairs:
        if whole is None or component is None:
            continue
        lines.append(
            csv_row(
                [
                    direction,
                    whole.name,
                    whole.number,
                    component.name,
                    component.number,
                    component.component_type or "",
                    component.manufacturer or whole.manufacturer or "",
                    component.platform or whole.platform or "",
                    component.file_name or whole.file_name or "",
                ]
            )
        )
    filename = f"{sanitize_stem(selected.name)}_关系表_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    return filename, csv_bytes(lines)


async def ledger_csv(session: AsyncSession, certificate_ids: list[int]) -> tuple[str, bytes]:
    if not certificate_ids:
        raise ValueError("没有可导出的证书。")
    order = {item_id: index for index, item_id in enumerate(certificate_ids)}
    certificates = list(
        await session.scalars(select(Certificate).options(selectinload(Certificate.certificate_type)).where(Certificate.id.in_(certificate_ids)))
    )
    certificates.sort(key=lambda item: order.get(item.id, 10**9))
    if not certificates:
        raise ValueError("没有找到可导出的证书。")
    all_certificates = {
        item.id: item
        for item in await session.scalars(select(Certificate).options(selectinload(Certificate.certificate_type)))
    }
    links = list(await session.scalars(select(CertificateLink)))
    pairings = {}
    for pairing in await session.scalars(select(TirePairing)):
        pairings[pairing.tire_certificate_id] = pairing.paired_tire_certificate_id
        pairings[pairing.paired_tire_certificate_id] = pairing.tire_certificate_id
    lines = [
        csv_row(
            [
                "业务类型", "证书名称", "证书编号", "证书类型", "整理分类", "证书层级", "平台", "厂家", "型式(type)", "变型(variant)",
                "ROPS种类", "零部件类型", "零部件细分", "轮胎代号", "轮胎层级", "配对轮胎", "配对轮胎编号",
                "发证日期", "有效期截止", "到期状态", "剩余天数", "附件文件名", "上级整机/整车证书",
                "上级整机/整车编号", "下属零部件数量", "下属零部件证书", "备注",
            ]
        )
    ]
    for certificate in certificates:
        parents = [all_certificates[link.whole_certificate_id] for link in links if link.component_certificate_id == certificate.id and link.whole_certificate_id in all_certificates]
        children = [all_certificates[link.component_certificate_id] for link in links if link.whole_certificate_id == certificate.id and link.component_certificate_id in all_certificates]
        paired = all_certificates.get(pairings.get(certificate.id, -1))
        reminder = certificate.certificate_type.reminder_days if certificate.certificate_type else 90
        if certificate.is_placeholder:
            status_label, days_left = "待补充", ""
        else:
            status_label, days_left = expiry_status(certificate.expiry_date, reminder)
        lines.append(
            csv_row(
                [
                    certificate.business_type or "",
                    certificate.name,
                    certificate.number,
                    certificate.certificate_type.name if certificate.certificate_type else "",
                    certificate.category,
                    "整机证书" if is_whole_certificate(certificate) else "零部件证书",
                    certificate.platform or "",
                    certificate.manufacturer or "",
                    certificate.model_type or "",
                    certificate.model_variant or "",
                    certificate.rops_kind or "",
                    certificate.component_type or "",
                    certificate.component_detail or "",
                    certificate.tire_code or "",
                    certificate.tire_ply_rating or "",
                    paired.name if paired else "",
                    paired.number if paired else "",
                    certificate.issue_date or "",
                    certificate.expiry_date or "",
                    status_label,
                    days_left,
                    certificate.file_name or "",
                    _join([item.name for item in parents]),
                    _join([item.number for item in parents]),
                    str(len(children)),
                    _join([f"{item.name}（{item.number}）" for item in children]),
                    certificate.notes or "",
                ]
            )
        )
    filename = f"证书台账_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    return filename, csv_bytes(lines)


def _bundle_file_name(certificate: Certificate, file_name: str, position: int | None) -> str:
    original = sanitize_stem(file_name or "附件")
    stem = original.rsplit(".", 1)[0]
    suffix = f".{original.rsplit('.', 1)[1]}" if "." in original else ""
    prefix = str(certificate.id) if position is None else f"{certificate.id}_{position}"
    return f"{prefix}_{sanitize_stem(stem)}{suffix.lower()}"


async def certificate_bundle(session: AsyncSession, certificate_id: int, *, include_files: bool = True) -> tuple[str, bytes, dict]:
    certificates = list(await session.scalars(
        select(Certificate).options(selectinload(Certificate.certificate_type)).order_by(Certificate.sort_order, Certificate.id)
    ))
    whole = next((item for item in certificates if item.id == certificate_id), None)
    if whole is None:
        raise ValueError("整机证书不存在。")
    if not is_whole_certificate(whole):
        raise ValueError("请选择整机或整车证书导出整套资料。")
    child_ids = {
        link.component_certificate_id
        for link in await session.scalars(select(CertificateLink).where(CertificateLink.whole_certificate_id == certificate_id))
    }
    records = [whole, *[item for item in certificates if item.id in child_ids]]
    files = await load_attachments(session, "certificate", records)
    buffer = io.BytesIO()
    missing = []
    exported = 0
    lines = [csv_row([
        "序号", "业务类型", "层级", "名称", "编号", "证书类型", "整理分类", "零部件类型", "零部件细分", "平台", "厂家",
        "型式", "变型", "ROPS种类", "轮胎代号", "轮胎层级", "发证日期", "失效日期", "原附件文件名",
        "附件相对路径", "附件情况", "整机名称", "整机证书编号", "备注",
    ])]

    def append_row(index: int, certificate: Certificate, entry_path: str, status: str) -> None:
        lines.append(csv_row([
            str(index + 1),
            certificate.business_type or "",
            "整机总证书" if index == 0 else "零部件分项证书",
            certificate.name,
            certificate.number,
            certificate.certificate_type.name if certificate.certificate_type else "",
            certificate.category,
            certificate.component_type or "",
            certificate.component_detail or "",
            certificate.platform or "",
            certificate.manufacturer or "",
            certificate.model_type or "",
            certificate.model_variant or "",
            certificate.rops_kind or "",
            certificate.tire_code or "",
            certificate.tire_ply_rating or "",
            certificate.issue_date or "",
            certificate.expiry_date or "",
            "; ".join(row.file_name for row in files[certificate.id]),
            entry_path,
            status,
            whole.name,
            whole.number,
            certificate.notes or "",
        ]))

    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    missing_files = [item.number for item in records if not files[item.id]]
    report = {
        "package_path": "",
        "export_mode": "files" if include_files else "list",
        "certificates_exported": len(records),
        "certificates_without_attachments": len(missing_files),
        "missing_files": missing_files,
        "attachments_exported": 0,
        "missing_attachments": missing,
    }
    if not include_files:
        for index, certificate in enumerate(records):
            if certificate.is_placeholder and not files[certificate.id]:
                status = "待补充"
            else:
                status = "已登记（未核验文件）" if files[certificate.id] else "未上传"
            append_row(index, certificate, "", status)
        filename = f"{sanitize_stem(whole.name)}_整套证书清单_{timestamp}.csv"
        report["package_path"] = filename
        return filename, csv_bytes(lines), report

    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for index, certificate in enumerate(records):
            folder = "整机证书" if index == 0 else "关联证书"
            paths = []
            rows = files[certificate.id]
            status = "待补充" if certificate.is_placeholder else "无附件"
            for position, row in enumerate(rows, 1):
                try:
                    await require_attachment(session, row.file_path)
                    data = storage.get(row.file_path)
                except FileNotFoundError:
                    missing.append(row.file_name)
                else:
                    name = _bundle_file_name(certificate, row.file_name, position if len(rows) > 1 else None)
                    entry_path = f"{folder}/{name}"
                    archive.writestr(entry_path, data)
                    paths.append(entry_path)
                    exported += 1
            if rows:
                status = "已包含" if len(paths) == len(rows) else ("部分附件缺失" if paths else "附件缺失")
            append_row(index, certificate, "; ".join(paths), status)
        archive.writestr("证书清单.csv", csv_bytes(lines))
    filename = f"{sanitize_stem(whole.name)}_整套证书_{timestamp}.zip"
    report["package_path"] = filename
    report["attachments_exported"] = exported
    return filename, buffer.getvalue(), report
