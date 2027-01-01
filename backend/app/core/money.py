"""Business currency: which codes are allowed and how amounts are written in PDFs."""
import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models.organization_setting import OrganizationSetting

DEFAULT_CURRENCY = "USD"

# Active ISO 4217 currencies.
CURRENCY_CODES = frozenset(
    """
    AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP
    CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG
    HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL
    MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR
    RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD
    TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWG
    """.split()
)

# Currencies whose smallest unit is the whole unit. Payment providers send these amounts as they are, not x100.
ZERO_DECIMAL_CURRENCIES = frozenset(
    "BIF CLP DJF GNF JPY KMF KRW MGA PYG RWF UGX VND VUV XAF XOF XPF".split()
)

# Only symbols the standard PDF fonts can draw; every other currency is written with its code.
_PDF_SYMBOLS = {"USD": "$", "GBP": "\u00a3", "EUR": "\u20ac"}


def format_money(value: Decimal | int | float, currency: str = DEFAULT_CURRENCY) -> str:
    places = 0 if currency in ZERO_DECIMAL_CURRENCIES else 2
    amount = Decimal(value)
    text = f"{abs(amount):,.{places}f}"
    sign = "-" if amount < 0 else ""
    symbol = _PDF_SYMBOLS.get(currency)
    return f"{sign}{symbol}{text}" if symbol else f"{sign}{currency} {text}"


async def org_currency(db: AsyncSession, org_id: uuid.UUID) -> str:
    code = await db.scalar(select(OrganizationSetting.currency).where(OrganizationSetting.org_id == org_id))
    return code or DEFAULT_CURRENCY
