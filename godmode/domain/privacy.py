"""
Kişisel veri koruma alan katmanı: 6698 sayılı KVKK Madde 12'deki veri güvenliği tedbirleri doğrultusunda metin
içindeki TCKN, telefon, IBAN ve e-posta bilgilerinin düzenli ifadelerle maskelenmesi.
"""

import re


def apply_kvkk_masking(text: str, anonymize_speakers: bool = False):
    """
    KVKK Madde 4 ve Madde 28/1-c kapsamında metin içindeki kişisel verileri
    (TCKN, Telefon, IBAN, E-Posta) otomatik maskeler.
    """
    masked_count = 0

    def _sub_and_count(pattern, repl, s):
        nonlocal masked_count
        new_s, n = re.subn(pattern, repl, s)
        masked_count += n
        return new_s

    # TR IBAN
    text = _sub_and_count(r"\bTR\d{2}\s?(?:\d{4}\s?){5}\d{2}\b", "[KVKK-IBAN-MASKELENDI]", text)
    # 11 haneli TCKN
    text = _sub_and_count(r"\b[1-9]\d{10}\b", "[KVKK-TCKN-MASKELENDI]", text)
    # Telefon numaraları
    # (+90 / 0 öneki, parantezli alan kodu ve boşluk/tire ayraçlı biçimler dahil)
    text = _sub_and_count(
        r"(?:\+90[\s\-]?|(?<![\w+])\(?0[\s\-]?|(?<![\w+]))\(?5\d{2}\)?[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}(?!\d)",
        "[KVKK-TEL-MASKELENDI]",
        text,
    )
    # E-posta adresleri
    text = _sub_and_count(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", "[KVKK-EPOSTA-MASKELENDI]", text)

    return text, masked_count
