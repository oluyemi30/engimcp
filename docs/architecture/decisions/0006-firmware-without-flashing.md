# 0006: Firmware builds without flashing

Accepted, December 2026.

The embedded module works with PlatformIO, as a separate program. PlatformIO is not a Python
dependency of EngiMCP: its pinned requirements conflict with ours, and people who write firmware have
it already.

**A build is not harmless.** Four facts about PlatformIO shaped the design. All come from its source.

1. `pio run` without a target uses `targets` from `platformio.ini`. A project with `targets = upload`
   would flash a board during a plain build. EngiMCP always names its own two targets, `buildprog` and
   `checkprogsize`, and refuses an environment that asks for others.
2. PlatformIO empties the build folder first. A project can point that folder anywhere, so EngiMCP
   refuses one that is outside the project, or is the project itself.
3. `extra_scripts` and flags that start with `!` run commands with the user's rights. The build stops
   unless the caller sets `allow_project_scripts`, and the message lists the commands.
4. `platformio.ini` can read any environment variable. The child process gets a short list of
   variables, without EngiMCP's token or cloud keys.

**A build needs approval**, through the new permission `project:build`. A platform package from the
registry is code too, and no check of `platformio.ini` can make it safe. A person decides.

**A person chooses the folders.** An AI client uses a project by name and cannot name a path. Folders
are added in Studio or with `engimcp firmware add`. Reading one uses the new permission `project:read`,
which is allowed by default because adding the folder was the decision. Source files are read without
following links. Files such as `.env` and `secrets.h` are refused, and quoted values after a name that
looks secret are hidden. That last step is a precaution, not a guarantee.

**There is no tool that flashes**, not even a disabled one. It will need its own design: which board is
on which port, and proof that the upload worked.

Compiling does not show that firmware works. `physically_verified` stays false.
