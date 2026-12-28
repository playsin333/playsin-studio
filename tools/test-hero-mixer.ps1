param(
    [Parameter(Mandatory=$true)][string]$Game,
    [switch]$AllHeroes,
    [string]$Packs,
    [string]$PreviousPacks,
    [string]$OriginalV9,
    [string]$V9b
)
$ErrorActionPreference='Stop'
if($PreviousPacks -and -not $AllHeroes){throw 'Use -AllHeroes with -PreviousPacks.'}
if($OriginalV9 -and -not $PreviousPacks){throw 'Use -PreviousPacks with -OriginalV9.'}
if($V9b -and -not $OriginalV9){throw 'Use -OriginalV9 with -V9b.'}
$root=Split-Path -Parent $PSScriptRoot
$build=(Get-Item -LiteralPath (Join-Path $root '.build')).FullName
$gameRoot=(Get-Item -LiteralPath $Game).FullName
if(-not (Test-Path -LiteralPath (Join-Path $gameRoot 'game\dota\pak01_dir.vpk') -PathType Leaf)){
    throw 'Pass the Dota installation root containing game\dota\pak01_dir.vpk.'
}
if((Get-Item -LiteralPath $build).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Use a local build directory.'}
$name='hero-mixer-tests-'+[Guid]::NewGuid().ToString('N')
$out=(New-Item -ItemType Directory -Path (Join-Path $build $name)).FullName
try {
    $files=(New-Item -ItemType Directory -Path (Join-Path $out 'HeroMixer')).FullName
    foreach($file in 'heroes.tsv','index.tsv','data.bin'){
        Copy-Item -LiteralPath (Join-Path $build "HeroMixer\$file") -Destination $files
    }
    $manifest=Join-Path $build 'HeroMixer\manifest.txt'
    $exe=Join-Path $out 'HeroMixerTests.exe'
    $refs=@('Windows.Media','Windows.Storage','Windows.Foundation') | ForEach-Object { "/r:$env:WINDIR/System32/WinMetadata/$_.winmd" }
    $refs+=@('/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll')
    foreach($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){
        $src=Join-Path $build "WebView\lib\net462\$dll"
        Copy-Item -LiteralPath $src -Destination $out
        $refs+="/r:$src"
    }
    $sources=@((Get-ChildItem -LiteralPath (Join-Path $root 'desktop') -Filter '*.cs').FullName)
    $sources+=@('cs2\Cs2Local.cs','cs2\Graphics.cs','cs2\Recovery.cs','tools\test-hero-mixer.cs') | ForEach-Object {Join-Path $root $_}
    & "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @refs /nologo /target:exe '/define:CS2_ENABLED;HERO_MIXER_TESTS' /main:HeroMixerTests /platform:x64 /utf8output /optimize+ /out:$exe "/resource:$manifest,Playsin.HeroMixer.txt" /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @sources
    if($LASTEXITCODE){throw 'Could not compile HeroMixer tests.'}
    $testArgs=@($gameRoot)
    if($AllHeroes){
        if(-not $Packs){$Packs=Join-Path (Split-Path -Parent $root) 'outputs\fernando-mod'}
        $reference=Join-Path $out 'references.tsv'
        $referenceArgs=@($Packs,$reference)
        if($PreviousPacks){$referenceArgs+=(Get-Item -LiteralPath $PreviousPacks).FullName}
        if($OriginalV9){$referenceArgs+=(Get-Item -LiteralPath $OriginalV9).FullName}
        if($V9b){$referenceArgs+=(Get-Item -LiteralPath $V9b).FullName}
        & python -B (Join-Path $PSScriptRoot 'hero-mixer-references.py') @referenceArgs
        if($LASTEXITCODE){throw 'Could not derive single-hero references from original packs.'}
        $testArgs+=$reference
        if($PreviousPacks){$testArgs+=$referenceArgs[2]}
        if($OriginalV9){$testArgs+=$referenceArgs[3]}
        if($V9b){$testArgs+=$referenceArgs[4]}
    }
    & $exe @testArgs
    if($LASTEXITCODE){throw 'HeroMixer tests failed.'}
} finally {
    $target=Get-Item -LiteralPath $out
    if($target.Parent.FullName -ne $build -or $target.Name -ne $name -or ($target.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-ChildItem -LiteralPath $target.FullName -Force -Recurse -Attributes ReparsePoint)){
        throw 'Unexpected test directory. Skipping cleanup.'
    }
    Remove-Item -LiteralPath $target.FullName -Recurse -Force
}
