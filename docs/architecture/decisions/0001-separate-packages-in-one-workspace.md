# 0001: Separate packages in one workspace

Accepted, December 2026.

Modules must be installable on their own, but one repository is easier to work in. The repository is
a uv workspace of small packages that find each other through entry points. The brief's folder
structure is followed where there is code. Empty folders for later disciplines were not created.
`packages/module-contracts`, `shared-schemas` and `units` were merged into one SDK, as each would
have held a single file.
