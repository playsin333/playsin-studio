$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$work=(Resolve-Path -LiteralPath (Join-Path $root '.build')).Path
if((Get-Item -LiteralPath $work -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Use a local build directory.'}
$id='studio-tools-'+[Guid]::NewGuid().ToString('N')
$out=(New-Item -ItemType Directory -Path (Join-Path $work $id)).FullName
try {
$exe=Join-Path $out 'StudioToolTests.exe'
$refs=@('Windows.Media','Windows.Storage','Windows.Foundation') | ForEach-Object { "/r:$env:WINDIR/System32/WinMetadata/$_.winmd" }
$refs+=@('/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll')
foreach($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){
    $src=Join-Path $root ".build\WebView\lib\net462\$dll"
    Copy-Item -LiteralPath $src -Destination $out
    $refs+="/r:$src"
}
$sources=@((Get-ChildItem -LiteralPath (Join-Path $root 'desktop') -Filter '*.cs').FullName)
$sources+=@('cs2\Cs2Local.cs','cs2\Graphics.cs','cs2\Recovery.cs','tools\test-studio-tools.cs') | ForEach-Object {Join-Path $root $_}
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @refs /nologo /target:exe /define:CS2_ENABLED /main:StudioToolTests /platform:x64 /utf8output /out:$exe /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @sources
if($LASTEXITCODE){throw 'Could not compile Studio tool tests.'}
& $exe $out
if($LASTEXITCODE){throw 'Studio tool tests failed.'}
} finally {
    $resolved=(Resolve-Path -LiteralPath $out).Path
    if($resolved -eq (Join-Path $work $id) -and
       !((Get-Item -LiteralPath $resolved -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -and
       !(Get-ChildItem -LiteralPath $resolved -Force -Recurse -Attributes ReparsePoint | Select-Object -First 1)){
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
