# Builds the editor and the desktop app and zips the result into publish\OpenSignalEdit-<version>.zip.
# Requires bun and the .NET SDK. Run from anywhere: powershell -File desktop\publish.ps1 [-Version 1.2.3]
param([string]$Version)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "publish\OpenSignalEdit"

if (Test-Path $out) { Remove-Item -Recurse -Force $out }
$props = @()
if ($Version) { $props += "-p:Version=$Version" }
dotnet publish (Join-Path $PSScriptRoot "OpenSignalEdit.csproj") -c Release -o $out @props
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed" }

# Debug symbols and the WPF control are not needed at runtime.
Get-ChildItem $out -Filter *.pdb | Remove-Item
Remove-Item (Join-Path $out "Microsoft.Web.WebView2.Wpf.dll") -ErrorAction SilentlyContinue

$version = (Get-Item (Join-Path $out "OpenSignalEdit.exe")).VersionInfo.ProductVersion -replace '\+.*$', ''
$zip = Join-Path $root "publish\OpenSignalEdit-$version.zip"
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path "$out\*" -DestinationPath $zip
Write-Host "Packed $zip"
