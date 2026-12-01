from sqlalchemy import select
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from models.entities import Certificate, CertificateType, EacCategoryTag

WHOLE_CATEGORIES = {"整机证书", "整车证书", "整车认证"}
EAC_TYPE = "俄罗斯CU认证"
COC_TYPE = "整机COC文件"
COC_KIND = "coc"
BUSINESS_TYPES = {"收获机", "拖拉机"}


def is_eac_type(certificate_type: CertificateType | None) -> bool:
    return bool(certificate_type) and (
        certificate_type.kind == "eac"
        or (not certificate_type.kind and certificate_type.name == EAC_TYPE)
    )


def is_coc_type(certificate_type: CertificateType | None) -> bool:
    return bool(certificate_type) and (
        certificate_type.kind == COC_KIND
        or (not certificate_type.kind and certificate_type.name == COC_TYPE)
    )


def is_whole_certificate(item: Certificate, certificate_type: CertificateType | None = None) -> bool:
    resolved_type = certificate_type or item.certificate_type
    if is_coc_type(resolved_type):
        return True
    if is_eac_type(resolved_type) and item.certificate_role:
        return item.certificate_role == "whole"
    return item.category in WHOLE_CATEGORIES


def classification_payload(
    payload: dict,
    certificate_type: CertificateType,
    *,
    creating: bool,
    existing: Certificate | None = None,
    legacy: bool = False,
) -> dict:
    body = dict(payload)
    business_type = body.get("business_type")
    if business_type not in (None, "", *BUSINESS_TYPES):
        raise ValueError("业务类型必须为收获机或拖拉机。")
    if creating and not legacy and not business_type:
        raise ValueError("新建证书时请选择业务类型。")
    if "business_type" in body or creating:
        body["business_type"] = business_type or None

    role = body.get("certificate_role")
    if role not in (None, "", "whole", "component"):
        raise ValueError("证书层级无效。")
    if is_eac_type(certificate_type):
        category = body.get("category") or ""
        if not isinstance(category, str):
            raise ValueError("EAC 整理分类必须为文本。")
        category = category.strip()
        category_required = (creating and not legacy) or bool(existing and existing.category.strip())
        if len(category) > 64 or (category_required and not category):
            raise ValueError("EAC 整理分类须填写 1 至 64 个字符。")
        if creating and not legacy and not role:
            raise ValueError("请选择 EAC 证书层级。")
        body["category"] = category
        body["certificate_role"] = role or (
            existing.certificate_role if existing else None
        ) or ("whole" if category in WHOLE_CATEGORIES else "component")
    elif is_coc_type(certificate_type):
        category = body.get("category") or ""
        if not isinstance(category, str):
            raise ValueError("整理分类必须为文本。")
        body["category"] = category.strip()
        body["certificate_role"] = "whole"
    elif "certificate_role" in body:
        body["certificate_role"] = role or None
    return body


def tag_insert_statement(label: str, dialect: str):
    label = label.strip()
    if not label or len(label) > 64:
        raise ValueError("EAC 分类标签须填写 1 至 64 个字符。")
    if dialect == "sqlite":
        return sqlite_insert(EacCategoryTag).values(label=label).on_conflict_do_nothing(index_elements=["label"])
    statement = mysql_insert(EacCategoryTag).values(label=label)
    return statement.on_duplicate_key_update(label=EacCategoryTag.label)


async def remember_eac_category(session, item: Certificate, certificate_type: CertificateType) -> None:
    if is_eac_type(certificate_type) and item.category.strip():
        await session.execute(tag_insert_statement(item.category, session.bind.dialect.name))


async def list_eac_categories(session) -> list[str]:
    return list(await session.scalars(select(EacCategoryTag.label).order_by(EacCategoryTag.label)))
