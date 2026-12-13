"""AlgoForge backend package."""

import os
import platform
from importlib.metadata import PackageNotFoundError, version

PACKAGE_NAME = "algoforge-backend"

try:
    # Reads the version from pyproject.toml, so it is only written in one place
    __version__ = version(PACKAGE_NAME)
except PackageNotFoundError:
    # The package isn't installed, for example when the code is just copied into Docker
    __version__ = "0.0.0+unknown"


def get_build_info() -> dict[str, str]:
    """Details about this running build, safe to show on a /health or /version route.

    BUILD_COMMIT and BUILD_TIME are optional environment variables, set when the
    Docker image is built or deployed. Never add secrets or settings here.
    """
    return {
        "name": PACKAGE_NAME,
        "version": __version__,
        "commit": os.getenv("BUILD_COMMIT", "unknown")[:12],
        "built_at": os.getenv("BUILD_TIME", "unknown"),
        "python": platform.python_version(),
    }


__all__ = ["PACKAGE_NAME", "__version__", "get_build_info"]
