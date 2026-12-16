"""Unit conversion helpers."""

from numbers import Real

POUNDS_TO_KILOGRAMS = 0.45359237


def pounds_to_kilograms(pounds: float) -> float:
    """Convert a mass in pounds (avoirdupois) to kilograms.

    Uses the exact international definition: 1 lb = 0.45359237 kg.

    Args:
        pounds: Mass in pounds. Must be a non-negative real number.

    Returns:
        The equivalent mass in kilograms.

    Raises:
        TypeError: If ``pounds`` is not a real number (``bool`` is rejected).
        ValueError: If ``pounds`` is negative.
    """
    if isinstance(pounds, bool) or not isinstance(pounds, Real):
        raise TypeError(f"pounds must be a real number, got {type(pounds).__name__}")
    if pounds < 0:
        raise ValueError(f"pounds must be non-negative, got {pounds}")
    return float(pounds) * POUNDS_TO_KILOGRAMS
