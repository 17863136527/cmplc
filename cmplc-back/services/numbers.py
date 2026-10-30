import unicodedata

SEPARATORS = set("-_./\\·—–")


def normalize_certificate_number(number: str) -> str:
    normalized = unicodedata.normalize("NFKC", number or "")
    return "".join(character.lower() for character in normalized if not character.isspace())


def similarity_key(number: str) -> str:
    return "".join(character for character in normalize_certificate_number(number) if character not in SEPARATORS)
