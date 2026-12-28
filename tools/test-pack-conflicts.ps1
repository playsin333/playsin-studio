$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$work=Join-Path $root '.build'
$sdk=Join-Path $work 'WebView\lib\net462'
if(!(Test-Path -LiteralPath $sdk)){throw 'Build Studio once to populate the local WebView2 SDK.'}
if((Get-Item -LiteralPath $work -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Use a local build directory.'}
$id='vpk-'+[Guid]::NewGuid().ToString('N').Substring(0,16)
$stage=(New-Item -ItemType Directory -Path (Join-Path $work $id)).FullName
try{
    $refs=@('Windows.Media','Windows.Storage','Windows.Foundation') | ForEach-Object { "/r:$env:WINDIR/System32/WinMetadata/$_.winmd" }
    $refs+=@('/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll')
    foreach($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){
        $src=Join-Path $sdk $dll
        Copy-Item -LiteralPath $src -Destination $stage
        $refs+="/r:$src"
    }
    # Any request to change a real worker or Run key is a test failure.
    $sources=@((Get-ChildItem -LiteralPath (Join-Path $root 'desktop') -Filter '*.cs' | Where-Object Name -ne 'LegacyCandy.cs').FullName)
    $sources+=Join-Path $PSScriptRoot 'test-pack-conflicts.cs'
    $exe=Join-Path $stage 'PackConflictTests.exe'
    & "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @refs /nologo /target:exe /main:PackConflictTests /platform:x64 /utf8output /out:$exe /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @sources
    if($LASTEXITCODE){throw 'Could not compile pack tests.'}
    & $exe
    if($LASTEXITCODE){throw 'Pack tests failed.'}
}finally{
    $expected=Join-Path (Resolve-Path -LiteralPath $work).Path $id
    $resolved=(Resolve-Path -LiteralPath $stage).Path
    if($resolved -eq $expected -and !((Get-Item -LiteralPath $stage -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -and
       !(Get-ChildItem -LiteralPath $stage -Force -Recurse -Attributes ReparsePoint | Select-Object -First 1)){
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
