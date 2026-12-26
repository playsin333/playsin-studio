param(
    [Parameter(Mandatory=$true)][string]$PreviousExe,
    [Parameter(Mandatory=$true)][string]$Package
)
$ErrorActionPreference='Stop'
$previous=(Resolve-Path -LiteralPath $PreviousExe).Path
$archive=(Resolve-Path -LiteralPath $Package).Path
$repo=Split-Path -Parent $PSScriptRoot
$work=Join-Path $repo '.build'
[void][IO.Directory]::CreateDirectory($work)
if((Get-Item -LiteralPath $work -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Use a local build directory'}
$id='check-update-'+[Guid]::NewGuid().ToString('N')
$stage=Join-Path $work $id
[void](New-Item -ItemType Directory -Path $stage)
try{
    $profileDir=(New-Item -ItemType Directory -Path (Join-Path $stage 'profile')).FullName
    $exe=Join-Path $stage 'ReleaseTest.exe'
    $source=Join-Path $PSScriptRoot 'test-release.cs'
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /platform:x64 /utf8output /out:$exe /r:System.Net.Http.dll /r:System.Web.Extensions.dll $source
    if($LASTEXITCODE){throw 'Release test compilation failed'}
    & $exe $previous $archive $profileDir
    if($LASTEXITCODE){throw 'Release test failed'}
}finally{
    $resolved=(Resolve-Path -LiteralPath $stage).Path
    if($resolved -eq (Join-Path (Resolve-Path -LiteralPath $work).Path $id) -and
       !(Get-ChildItem -LiteralPath $stage -Force -Recurse -Attributes ReparsePoint | Select-Object -First 1)){
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
