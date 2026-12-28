$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$build=Join-Path $root '.build'
if(!(Test-Path -LiteralPath $build)){New-Item -ItemType Directory -Path $build | Out-Null}
if((Get-Item -LiteralPath $build -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Use a local build directory.'}
$id='widget-check-'+[Guid]::NewGuid().ToString('N')
$fixture=(New-Item -ItemType Directory -Path (Join-Path $build $id)).FullName
try {
$exe=Join-Path $fixture 'WidgetServiceTests.exe'
$refs=@('Windows.Media','Windows.Storage','Windows.Foundation') | ForEach-Object { "/r:$env:WINDIR/System32/WinMetadata/$_.winmd" }
$refs+=@('/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll')
$sources='MusicBackground','LegacyCandy','ModSlot','MenuBackup','MatchHistory','MatchWidgetCache' |
    ForEach-Object { Join-Path $PSScriptRoot "../desktop/$_.cs" }
$sources+=Join-Path $PSScriptRoot 'test-widget-service.cs'
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @refs /nologo /target:exe /platform:x64 /utf8output /out:$exe /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @sources
if($LASTEXITCODE){throw 'Could not compile widget service tests.'}
& $exe $fixture
if($LASTEXITCODE){throw 'Widget service tests failed.'}
} finally {
    $resolved=(Resolve-Path -LiteralPath $fixture).Path
    if($resolved -eq (Join-Path (Resolve-Path -LiteralPath $build).Path $id) -and
       !((Get-Item -LiteralPath $resolved -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -and
       !(Get-ChildItem -LiteralPath $resolved -Force -Attributes ReparsePoint | Select-Object -First 1)){
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
