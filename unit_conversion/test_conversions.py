import pytest

from conversions import POUNDS_TO_KILOGRAMS, pounds_to_kilograms


@pytest.mark.parametrize(
    ("pounds", "expected"),
    [
        (0, 0.0),
        (1, 0.45359237),
        (150, 68.0388555),
        (2.5, 1.133980925),
    ],
)
def test_pounds_to_kilograms(pounds, expected):
    assert pounds_to_kilograms(pounds) == pytest.approx(expected)


def test_one_pound_uses_exact_factor():
    assert POUNDS_TO_KILOGRAMS == 0.45359237
    assert pounds_to_kilograms(1) == 0.45359237


def test_returns_float():
    assert isinstance(pounds_to_kilograms(10), float)


@pytest.mark.parametrize("pounds", [-1, -0.001])
def test_negative_raises_value_error(pounds):
    with pytest.raises(ValueError):
        pounds_to_kilograms(pounds)


@pytest.mark.parametrize("pounds", ["10", None, True, False])
def test_non_numeric_raises_type_error(pounds):
    with pytest.raises(TypeError):
        pounds_to_kilograms(pounds)
