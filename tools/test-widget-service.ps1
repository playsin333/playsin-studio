$ErrorActionPreference='Stop'
$out=Join-Path $PSScriptRoot ('../.build/widget-check/'+[Guid]::NewGuid().ToString('N'))
$fixture=(New-Item -ItemType Directory -Path $out -Force).FullName
$exe=Join-Path $fixture 'WidgetServiceTests.exe'
$refs=@('Windows.Media','Windows.Storage','Windows.Foundation') | ForEach-Object { "/r:$env:WINDIR/System32/WinMetadata/$_.winmd" }
$refs+=@('/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll')
$sources='MusicBackground','CandyBackground','CandyCounter','MenuBackup','MatchHistory','MatchWidgetCache' |
    ForEach-Object { Join-Path $PSScriptRoot "../desktop/$_.cs" }
$sources+=Join-Path $PSScriptRoot 'test-widget-service.cs'
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @refs /nologo /target:exe /platform:x64 /utf8output /out:$exe /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @sources
if($LASTEXITCODE){throw 'Could not compile widget service tests.'}
& $exe $fixture
if($LASTEXITCODE){throw 'Widget service tests failed.'}
