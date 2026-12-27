# Optional per-user install of an extracted Windows package. No PATH or registry changes.
[CmdletBinding()]
param([string]$Destination = (Join-Path $env:LOCALAPPDATA 'CadMotion/Desktop'))
$ErrorActionPreference='Stop'
if (Test-Path -LiteralPath $Destination) {throw 'Destination already exists. Select an unused folder with -Destination.'}
foreach ($relative in 'CadMotion.exe','resources/python/python.exe','resources/app/main.cjs') {
    if(-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $relative) -PathType Leaf)){throw 'Run from an extracted CadMotion package.'}
}
$absolute = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if ($absolute.StartsWith(($PSScriptRoot + [IO.Path]::DirectorySeparatorChar),[StringComparison]::OrdinalIgnoreCase)) {throw 'Choose a destination outside the package.'}
New-Item -ItemType Directory -Path $absolute | Out-Null
Get-ChildItem -LiteralPath $PSScriptRoot -Force | Copy-Item -Destination $absolute -Recurse -Force
Write-Output (Join-Path $absolute 'CadMotion.exe')
