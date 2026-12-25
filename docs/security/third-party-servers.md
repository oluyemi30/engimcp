# Servers from other people

An MCP server is a program. When your AI client starts one, it can do what you can do on your
computer. The Hub helps you to decide. It cannot make a server safe.

## What the labels mean

- **EngiMCP**: made in this repository.
- **Reviewed**: a named maintainer read the code of that exact version. A newer version loses the label.
- **Not reviewed**: nobody here has read the code. The listing was compared with the publisher's page.

## What EngiMCP does

- It never installs or starts a server by itself. AI clients have no tool that does.
- Settings always name an exact version, so a later release cannot change what runs. The packages that
  a server depends on are not fixed, and can change.
- A connection test shows the command, and runs only that. The program sees no keys from your
  environment, but it can read your files.
- A test of an address refuses private networks and does not follow redirects. A check of the name
  comes first, so a hostile name server could still answer differently a moment later.
- Keys are not stored, logged or returned.
- A listing cannot contain a free command, shell characters in an address, or a link that is not https.

## What you should do

1. Open the source. Is it the project that you meant?
2. Read "Before you use it". Give a file server one folder, not your whole disk.
3. Keep keys that can write or pay away from servers that do not need them.
4. Remember that text from a web page, a paper or a circuit can contain instructions for the model.

## Reporting and withdrawal

Use "Report a problem with this server". For a security hole that is not public, use a
[private report](https://github.com/oluyemi30/engimcp/security/advisories/new). A maintainer withdraws
a server by setting `status` to `suspended` with a reason. The website shows it after the next
deployment, and the desktop app after the next update.
