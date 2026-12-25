# Module system

A module is a Python package that exposes an `EngineeringModule` through the `engimcp.modules` entry
point group. Installing the package makes it discoverable. Nothing in the core names a module, except
the list of first-party packages that are trusted by default.

## Status

| Status | Meaning |
| --- | --- |
| ready | Loaded and on |
| disabled | Turned off, or a module it depends on is off |
| untrusted | Installed, but not loaded. No code from it has been imported |
| failed | It could not be loaded. The reason is shown, and other modules carry on |

A module fails to load when its id differs from its entry point, its `requires_engimcp` range excludes
this version, a dependency is missing, a tool name is taken, or a tool uses a permission that its
manifest does not declare.

The manifest carries `schema_version`, now `"1"`. It changes only when an old manifest would no longer
be read correctly.
