# Uses the Windows .NET Framework compiler. With no options this is fully offline.
# -Archive FILE or -Download also checks a real ZIP and a temporary fake game.
# -DotaPath DIR reads the local client files. -Export DIR creates a new data-only folder.
[CmdletBinding(DefaultParameterSetName='Offline')]
param(
    [Parameter(Mandatory, ParameterSetName='Archive')][string]$Archive,
    [Parameter(Mandatory, ParameterSetName='Download')][switch]$Download,
    [string]$DotaPath, [string]$Export
)
$ErrorActionPreference = 'Stop'
if ($DotaPath -and !$Archive -and !$Download) { throw 'Use -Archive or -Download with -DotaPath.' }
if ($Export -and (!$DotaPath -or (Test-Path -LiteralPath $Export))) { throw 'Use -DotaPath and a new directory for -Export.' }
$root = Split-Path -Parent $PSScriptRoot
$test = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('studio-carnival-' + [Guid]::NewGuid().ToString('N')))).FullName
try {
    $exe = Join-Path $test 'TestCarnival.exe'
    $src = 'desktop\ModSlot.cs','desktop\MenuBackup.cs','desktop\CarnivalData.cs','desktop\CarnivalTranslation.cs','tools\test-carnival-translation.cs' | ForEach-Object { Join-Path $root $_ }
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /platform:x64 /utf8output /codepage:65001 /out:$exe /r:System.Net.Http.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @src
    if ($LASTEXITCODE) { throw 'Cannot compile Carnival tests.' }
    $params = @($test)
    if ($Download) { $params += '-download' }
    if ($Archive) { $params += (Resolve-Path -LiteralPath $Archive).Path }
    if ($DotaPath) { $params += (Resolve-Path -LiteralPath $DotaPath).Path }
    if ($Export) { $params += $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Export) }
    & $exe @params
    if ($LASTEXITCODE) { throw 'Carnival tests failed.' }
} finally {
    $resolved = (Resolve-Path -LiteralPath $test).Path
    if ((Split-Path -Parent $resolved) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and (Split-Path -Leaf $resolved) -match '^studio-carnival-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
