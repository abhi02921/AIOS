"""Regenerate Python Pydantic contracts from canonical shared schemas."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parents[4]
    generated = root / "apps/runtime/src/aios_runtime/generated"
    schemas = root / "packages/shared/schema"
    common = [
        sys.executable,
        "-m",
        "datamodel_code_generator",
        "--input-file-type",
        "jsonschema",
        "--output-model-type",
        "pydantic_v2.BaseModel",
        "--target-python-version",
        "3.12",
        "--use-union-operator",
        "--use-standard-collections",
        "--disable-timestamp",
    ]
    for source, destination in (
        (
            schemas / "graph-spec.schema.json",
            generated / "graph_spec.py",
        ),
        (
            schemas / "redis-envelope.schema.json",
            generated / "redis_envelope.py",
        ),
    ):
        subprocess.run(
            [
                *common,
                "--input",
                str(source),
                "--output",
                str(destination),
            ],
            check=True,
        )


if __name__ == "__main__":
    main()
