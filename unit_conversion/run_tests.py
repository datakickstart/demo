"""Run the conversion tests without writing to workspace files."""

import sys
from pathlib import Path


def main() -> int:
    sys.dont_write_bytecode = True

    import pytest

    test_file = (
        Path(main.__code__.co_filename).resolve().with_name("test_conversions.py")
    )
    return int(pytest.main([str(test_file), "-q", "-p", "no:cacheprovider"]))


if __name__ == "__main__":
    exit_code = main()
    if exit_code != 0:
        raise RuntimeError(f"pytest failed with exit code {exit_code}")
