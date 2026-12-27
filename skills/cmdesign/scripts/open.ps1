[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$OutputDir,
    [string]$Name = ('section-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)),
    [string]$Prompt,
    [string]$InputFile,
    [string]$AppPath
)
$ErrorActionPreference = 'Stop'
if (-not $AppPath) {
    $folder = if ($env:CADMOTION_DESKTOP) { $env:CADMOTION_DESKTOP } else { Join-Path $env:LOCALAPPDATA 'CadMotion/Desktop' }
    $AppPath = Join-Path $folder 'CadMotion.exe'
}
if (-not (Test-Path -LiteralPath $AppPath -PathType Leaf)) { throw 'CadMotion Desktop not found. Supply -AppPath or set CADMOTION_DESKTOP.' }
if ($Name -notmatch '^[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,111}$' -or $Name -match '[. ]$') { throw 'Choose a plain file stem.' }
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDir)
$receipt = Join-Path $target ($Name + '.result.json')
foreach ($extension in '.result.json', '.png', '.json') {
    if (Test-Path -LiteralPath (Join-Path $target ($Name + $extension))) { throw 'Output already exists. Use a new -Name.' }
}
$launch = [System.Diagnostics.ProcessStartInfo]::new()
$launch.FileName = (Resolve-Path -LiteralPath $AppPath).Path
$launch.UseShellExecute = $false
$launch.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Normal
$arguments = @('--output-dir', $target, '--name', $Name)
if ($Prompt) { $arguments += @('--prompt', $Prompt) }
if ($InputFile) { $arguments += @('--input', (Resolve-Path -LiteralPath $InputFile).Path) }
if ($null -ne $launch.ArgumentList) {
    foreach ($arg in $arguments) { $launch.ArgumentList.Add($arg) }
} else {
    $quoted = foreach ($arg in $arguments) { '"' + ($arg -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"' }
    $launch.Arguments = $quoted -join ' '
}
$launch.RedirectStandardOutput = $true
$proc = [System.Diagnostics.Process]::Start($launch)
try {
    $drain = $proc.StandardOutput.ReadToEndAsync()
    $proc.WaitForExit()
    if (-not (Test-Path -LiteralPath $receipt)) { throw ('No completion receipt. Process exit code ' + $proc.ExitCode) }
    $result = Get-Content -LiteralPath $receipt -Encoding UTF8 -Raw | ConvertFrom-Json
    if ($result.status -eq 'completed') {
        if (-not (Test-Path -LiteralPath $result.json) -or -not (Test-Path -LiteralPath $result.png)) { throw 'Incomplete drawing files' }
    } elseif ($result.status -ne 'cancelled') { throw 'Unknown drawing status' }
    $result | ConvertTo-Json -Compress
} finally { $proc.Dispose() }
