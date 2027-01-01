"""Finds figures in an AI answer that are in none of the data it was given.

A model can misread or invent an amount. Every figure in the answer must appear in what was looked up, apart
from ordinary rounding ("12.5k" for 12,480). Anything else is shown to the reader as not verified.
"""
import re
from collections.abc import Iterable
from decimal import Decimal

_UUID = re.compile(r"\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b", re.IGNORECASE)
_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?"
_DATE = re.compile(
    rf"\b\d{{4}}-\d{{2}}(?:-\d{{2}})?\b|\b{_MONTH}\s+\d{{1,2}}(?:st|nd|rd|th)?\b(?!,?\d)|"
    rf"\b\d{{1,2}}(?:st|nd|rd|th)?\s+(?:of\s+)?{_MONTH}\b",
    re.IGNORECASE,
)
_LIST_MARK = re.compile(r"(?m)^\s*\d{1,2}[.)]\s")
_NUMBER = re.compile(
    r"(?<![\w.])(?P<n>\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)"
    r"\s?(?P<scale>k|m|bn|thousand|million|billion|lakh|crore)?(?![\w])\s?(?P<unit>%|percent|days?|weeks?|months?)?",
    re.IGNORECASE,
)
_SCALES = {
    "k": 10**3, "thousand": 10**3, "lakh": 10**5, "m": 10**6, "million": 10**6, "crore": 10**7,
    "bn": 10**9, "billion": 10**9,
}
# "the top 3", "your 2 locations": too small to mislead unless it is a percentage or a length of time.
_SMALL = 12


# Some models write 2026-12-31 and "58 %" with special hyphens and spaces.
_PLAIN_CHARACTERS = str.maketrans(
    {**dict.fromkeys("\u2010\u2011\u2012\u2013\u2212", "-"), **dict.fromkeys("\u00a0\u2007\u2009\u202f", " ")}
)


def _clean(text: str) -> str:
    text = text.translate(_PLAIN_CHARACTERS)
    # A figure glued to its currency ("PKR1,200", "$1,200") must still be seen as a number.
    text = re.sub(r"(?<=[A-Za-z$£€₨₹])(?=\d{1,3}(?:,\d{3})+|\d+\.\d{2}\b)", " ", text)
    return _LIST_MARK.sub(" ", _DATE.sub(" ", _UUID.sub(" ", text)))


def _tolerance(text: str, scale: int) -> Decimal:
    """Half of the last digit that was written: 12,000 may stand for 11,500 to 12,500, but never more than 1% off."""
    digits = text.replace(",", "")
    decimals = len(digits.split(".")[1]) if "." in digits else 0
    exact = Decimal(scale) / (Decimal(2) * 10**decimals)
    if decimals or scale != 1:
        return exact
    zeros = len(digits) - len(digits.rstrip("0"))
    return max(exact, min(Decimal(10**zeros) / 2, Decimal(digits) / 100))


def _numbers(text: str) -> Iterable[tuple[str, Decimal, Decimal, bool]]:
    for match in _NUMBER.finditer(_clean(text)):
        raw, unit = match["n"], match["unit"]
        scale = _SCALES.get((match["scale"] or "").lower(), 1)
        yield match[0].strip(), Decimal(raw.replace(",", "")) * scale, _tolerance(raw, scale), bool(unit)


def unverified_numbers(answer: str, known_texts: Iterable[str]) -> list[str]:
    known = {value for text in known_texts for _, value, _, _ in _numbers(text)}
    found: list[str] = []
    for shown, value, tolerance, has_unit in _numbers(answer):
        if value <= _SMALL and value == int(value) and not has_unit and "." not in shown:
            continue
        if 2000 <= value <= 2100 and not has_unit and "," not in shown and "." not in shown:
            continue  # a year
        if not any(abs(value - k) <= tolerance for k in known) and shown not in found:
            found.append(shown)
    return found
