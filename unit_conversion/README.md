# Unit conversion tests

From the repository root, run the local suite:

```bash
uvx pytest unit_conversion -q
```

To exercise the job entrypoint locally:

```bash
uvx --from pytest==9.2.0 python unit_conversion/run_tests.py
```

Deploy and run this standalone bundle (independent of `azure_databricks_dw`):

```bash
cd unit_conversion
databricks bundle validate -t dev --profile DEFAULT
databricks bundle deploy -t dev --profile DEFAULT
databricks bundle run unit_conversion_tests -t dev --profile DEFAULT
```

The default `dev` target uses development mode. Its single Python task runs on
serverless compute with environment version 6 and pinned pytest, using STANDARD
performance mode to prioritize cost. No cluster configuration is required.
The runner disables bytecode writes and pytest's cache for read-only workspace
files, and raises on any nonzero pytest exit code so test failures fail the job.
Successful runs return normally because serverless treats `SystemExit(0)` as an
error.
It locates tests using the entrypoint's code filename because serverless can
execute Python scripts without defining `__file__`.
