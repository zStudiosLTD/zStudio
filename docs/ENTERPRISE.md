# Deploying zStudio in an organisation

zStudio can be managed machine-wide: IT can turn off its network features for every user with a policy file, pushed with your usual tools (Jamf, Intune, Group Policy, Ansible…). Everything zStudio does locally keeps working under any policy.

What each feature sends is described in [DATA-FLOWS.md](DATA-FLOWS.md). For a security overview, SBOM and checksums, see [SECURITY.md](../SECURITY.md).

## The policy file

Create `policy.json` in a location only administrators can write:

| OS | Path |
|---|---|
| macOS | `/Library/Application Support/zStudio/policy.json` |
| Windows | `%ProgramData%\zStudio\policy.json` (usually `C:\ProgramData\zStudio\policy.json`) |
| Linux | `/etc/zstudio/policy.json` |

```json
{
  "disableTelemetry": true,
  "disableAutoUpdate": true,
  "disableMcpServer": true,
  "disableCloudFeatures": true
}
```

| Setting | Effect |
|---|---|
| `disableTelemetry` | No usage statistics and no crash reports. The Help menu option is greyed out. |
| `disableAutoUpdate` | No update checks, downloads or prompts. Deploy new versions yourself. Help → Check for Updates says updates are managed by your organisation. |
| `disableMcpServer` | The local MCP server (for AI agents such as Claude Code) doesn't start, so no local port is opened. |
| `disableCloudFeatures` | No sign-in and no contact with zStudio's servers or OpenAI: cloud AI image generation, AI Chat and credits are unavailable. Saved sign-ins are ignored. Also stops update checks and crash reports. |

Leave out a setting, or set it to `false`, to keep that feature on. Only the literal value `true` turns a setting on.

The policy is read when zStudio starts; restart zStudio after changing it.

If the file exists but can't be read or isn't valid JSON, zStudio **fails closed** and turns off all four.

## Environment variables

The same settings can be set as environment variables, e.g. for a single machine or a test:

```
ZSTUDIO_DISABLE_TELEMETRY=1
ZSTUDIO_DISABLE_AUTO_UPDATE=1
ZSTUDIO_DISABLE_MCP_SERVER=1
ZSTUDIO_DISABLE_CLOUD_FEATURES=1
```

Environment variables can only turn more things off. Nothing a user sets can re-enable a feature the policy file turns off.

## Example: macOS

```sh
sudo mkdir -p "/Library/Application Support/zStudio"
sudo tee "/Library/Application Support/zStudio/policy.json" > /dev/null <<'EOF'
{ "disableTelemetry": true, "disableAutoUpdate": true, "disableMcpServer": true, "disableCloudFeatures": true }
EOF
sudo chmod 644 "/Library/Application Support/zStudio/policy.json"
```

## Example: Windows (PowerShell, as administrator)

```powershell
New-Item -ItemType Directory -Force "$env:ProgramData\zStudio" | Out-Null
'{ "disableTelemetry": true, "disableAutoUpdate": true, "disableMcpServer": true, "disableCloudFeatures": true }' |
  Set-Content -Encoding utf8 "$env:ProgramData\zStudio\policy.json"
```

## Verifying downloads

Each release on GitHub includes `SHA256SUMS.txt` and an SBOM (`zStudio-sbom.cdx.json`, CycloneDX). Check an installer before deploying it:

```sh
shasum -a 256 -c SHA256SUMS.txt --ignore-missing        # macOS
sha256sum -c SHA256SUMS.txt --ignore-missing            # Linux
```
```powershell
(Get-FileHash .\zStudio-latest.exe -Algorithm SHA256).Hash   # Windows: compare with SHA256SUMS.txt
```
