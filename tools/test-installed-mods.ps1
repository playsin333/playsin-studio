# Optional integration run. Only these three files are copied, and the test
# executable never receives the input folder or any real profile path.
param([string]$CopyFrom)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$work=Join-Path $root '.build'
$sdk=Join-Path $work 'WebView\lib\net462'
if(!(Test-Path -LiteralPath $sdk)){throw 'Build Studio once to populate the local WebView2 SDK.'}
if((Get-Item -LiteralPath $work -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Use a local build directory.'}
$id='installed-mods-'+[Guid]::NewGuid().ToString('N').Substring(0,16)
$stage=(New-Item -ItemType Directory -Path (Join-Path $work $id)).FullName
try{
    $refs=@('Windows.Media','Windows.Storage','Windows.Foundation') | ForEach-Object { "/r:$env:WINDIR/System32/WinMetadata/$_.winmd" }
    $refs+=@('/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll')
    foreach($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){
        $src=Join-Path $sdk $dll
        Copy-Item -LiteralPath $src -Destination $stage
        $refs+="/r:$src"
    }
    # Observe shutdown requests in memory, without touching registry or workers.
    $sources=@((Get-ChildItem -LiteralPath (Join-Path $root 'desktop') -Filter '*.cs' | Where-Object Name -ne 'LegacyCandy.cs').FullName)
    $sources+=Join-Path $PSScriptRoot 'test-installed-mods.cs'
    $sources+=Join-Path $PSScriptRoot 'test-mod-profiles.cs'
    $sources+=Join-Path $PSScriptRoot 'test-mod-library.cs'
    $sources+=Join-Path $PSScriptRoot 'test-mod-commands.cs'
    $sources+=Join-Path $PSScriptRoot 'test-mod-copies.cs'
    $sources+=Join-Path $PSScriptRoot 'test-play-panels.cs'
    $exe=Join-Path $stage 'InstalledModTests.exe'
    & "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @refs /nologo /target:exe /main:InstalledModTests /platform:x64 /utf8output /out:$exe /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @sources
    if($LASTEXITCODE){throw 'Could not compile installed mod tests.'}
    $hashes=@{}
    if($CopyFrom){
        $inputs=New-Item -ItemType Directory -Path (Join-Path $stage 'inputs')
        foreach($name in 'pak02_dir.vpk','pak03_dir.vpk','pak45_dir.vpk'){
            $src=Join-Path $CopyFrom $name
            $file=Get-Item -LiteralPath $src -Force
            if($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw "Expected a regular file: $name"}
            $hashes[$src]=(Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash
            $copy=Join-Path $inputs.FullName $name
            [IO.File]::Copy($file.FullName,$copy)
            if((Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash -ne $hashes[$src]){throw "Copy changed: $name"}
        }
        & $exe --copies
    }else{
        & $exe
    }
    if($LASTEXITCODE){throw 'Installed mod tests failed.'}
    foreach($src in $hashes.Keys){
        if((Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash -ne $hashes[$src]){throw "Input changed: $src"}
    }
    if($CopyFrom){Write-Output 'PASS all three input hashes verified before and after the test'}
}finally{
    $expected=Join-Path (Resolve-Path -LiteralPath $work).Path $id
    $resolved=(Resolve-Path -LiteralPath $stage).Path
    if($resolved -eq $expected -and !((Get-Item -LiteralPath $stage -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -and
       !(Get-ChildItem -LiteralPath $stage -Force -Recurse -Attributes ReparsePoint | Select-Object -First 1)){
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
