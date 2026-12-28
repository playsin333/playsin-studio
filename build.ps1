param([switch]$SkipEditorBuild, [string]$OutputDirectory = 'release', [switch]$Cs2Local, [switch]$WithCs2, [switch]$WithHeroMixer)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Check-Exit { if($LASTEXITCODE -ne 0){throw "Build step failed ($LASTEXITCODE)"} }
New-Item -ItemType Directory -Force "$OutputDirectory/www" | Out-Null
Get-ChildItem designer -Exclude README.md | Copy-Item -Destination "$OutputDirectory/www" -Recurse -Force
$sourceUI = 'designer'
$extras = @()
if($Cs2Local -or $WithCs2){
    $extras = @('/define:CS2_ENABLED', 'cs2\Cs2Local.cs', 'cs2\Graphics.cs','cs2\Recovery.cs')
    if($Cs2Local){ $extras += '/define:STUDIO_PRIVATE' }
    Copy-Item -LiteralPath 'cs2/README.md' -Destination "$OutputDirectory/CS2/README.md" -Force
    $sourceUI = "$OutputDirectory/www"
    New-Item -ItemType Directory -Force "$sourceUI/cs2" | Out-Null
    Get-ChildItem -LiteralPath 'cs2/ui' -File | Copy-Item -Destination "$sourceUI/cs2" -Force
    $htmlPath=(Resolve-Path "$sourceUI/customize.html").Path
    $csHtml=[IO.File]::ReadAllText($htmlPath).Replace('</head>','<link rel="stylesheet" href="cs2/shared.css"></head>').Replace('</body>','<script type="module" src="cs2/editor.js"></script></body>')
    [IO.File]::WriteAllText($htmlPath,$csHtml,[Text.UTF8Encoding]::new($false))
}
if($WithHeroMixer){
    $sourceMixer=Join-Path $PSScriptRoot '.build\HeroMixer'
    $manifestPath=Join-Path $sourceMixer 'manifest.txt'
    $checksums=@(Get-Content -LiteralPath $manifestPath)
    if($checksums.Count -ne 3){throw 'Invalid hero mixer manifest'}
    $outputMixer=Join-Path $OutputDirectory 'HeroMixer'
    New-Item -ItemType Directory -Force -Path $outputMixer | Out-Null
    $i=0
    foreach($part in 'heroes.tsv','index.tsv','data.bin'){
        $src=Join-Path $sourceMixer $part
        if((Get-FileHash -LiteralPath $src).Hash -ne $checksums[$i]){throw "Hero mixer hash mismatch $part"}
        Copy-Item -LiteralPath $src -Destination $outputMixer -Force
        $i++
    }
    $extras+="/resource:$manifestPath,Playsin.HeroMixer.txt"
}
$sdk='.build/WebView'
$pkg=Join-Path $sdk 'sdk.zip'
New-Item -ItemType Directory -Force $sdk | Out-Null
if(!(Test-Path $pkg)){
    [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
    $client=New-Object Net.WebClient
    $download="$pkg.$([guid]::NewGuid().ToString('N')).tmp"
    try{
        $client.DownloadFile('https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg',[IO.Path]::GetFullPath($download))
        Move-Item -LiteralPath $download -Destination $pkg
    }finally{$client.Dispose();if(Test-Path -LiteralPath $download){Remove-Item -LiteralPath $download}}
}
$sha=[Security.Cryptography.SHA256]::Create()
$stream=[IO.File]::OpenRead((Resolve-Path $pkg).Path)
try{$checksum=[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','')}finally{$stream.Dispose();$sha.Dispose()}
if($checksum -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'){throw 'SDK checksum mismatch'}
if(!(Test-Path "$sdk/lib/net462/Microsoft.Web.WebView2.Core.dll")){
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path $pkg).Path,(Resolve-Path $sdk).Path)
}
foreach($file in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){Copy-Item "$sdk/lib/net462/$file" $OutputDirectory -Force}
Copy-Item "$sdk/runtimes/win-x64/native/WebView2Loader.dll" $OutputDirectory -Force
$csc="$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$mediaRefs=@('Windows.Media','Windows.Storage','Windows.Foundation') | ForEach-Object { "/r:$env:WINDIR/System32/WinMetadata/$_.winmd" }
$mediaRefs+=@('/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$interfaceZip=Join-Path (Resolve-Path '.build') ('interface-'+[Guid]::NewGuid()+'.zip')
try {
[IO.Compression.ZipFile]::CreateFromDirectory((Resolve-Path $sourceUI).Path,$interfaceZip)
& $csc @mediaRefs /resource:"$interfaceZip,Playsin.Interface.zip" /nologo /win32icon:designer/assets/studio.ico /target:winexe /platform:x64 /optimize+ /utf8output /out:$OutputDirectory\PlaysinStudio.exe /r:$OutputDirectory\Microsoft.Web.WebView2.Core.dll /r:$OutputDirectory\Microsoft.Web.WebView2.WinForms.dll /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll @extras desktop\*.cs
Check-Exit
} finally { Remove-Item -LiteralPath $interfaceZip -ErrorAction SilentlyContinue }
$binaryVersion=[Reflection.AssemblyName]::GetAssemblyName((Resolve-Path "$OutputDirectory/PlaysinStudio.exe").Path).Version.ToString(3)
$html=[IO.File]::ReadAllText((Resolve-Path "$OutputDirectory/www/customize.html").Path)
if(!$html.Contains("<small>$binaryVersion</small>") -or !$html.Contains("<p>$binaryVersion · Windows x64</p>")){
    throw "UI version does not match PlaysinStudio.exe ($binaryVersion)"
}
New-Item -ItemType Directory -Force $OutputDirectory/licenses | Out-Null
Copy-Item LICENSE $OutputDirectory/licenses/Code-GPL-3.0.txt -Force
Copy-Item docs/ASSETS.md $OutputDirectory/licenses/Assets.md -Force
Get-ChildItem $sdk -File | Where-Object Name -Match 'license|notice' | Copy-Item -Destination $OutputDirectory/licenses -Force
Copy-Item README.md $OutputDirectory -Force
Copy-Item LICENSE $OutputDirectory -Force
New-Item -ItemType Directory -Force "$OutputDirectory/docs" | Out-Null
Copy-Item docs/* "$OutputDirectory/docs" -Recurse -Force
# The Windows archive contains the runtime and guides. Source-only links belong to the repository.
foreach($relative in 'README.md','docs/ASSETS.md','licenses/Assets.md'){
    $file=(Resolve-Path -LiteralPath (Join-Path $OutputDirectory $relative)).Path
    $markdown=[IO.File]::ReadAllText($file)
    $markdown=$markdown -replace '\]\((?:\.\./)?((?:desktop|designer|tools)/[^)]+)\)','](https://github.com/playsin333/playsin-studio/blob/main/$1)'
    if(!$WithCs2 -and !$Cs2Local){
        $markdown=$markdown -replace '\]\(cs2/README.md\)','](https://github.com/playsin333/playsin-studio/blob/main/cs2/README.md)'
    }
    [IO.File]::WriteAllText($file,$markdown,[Text.UTF8Encoding]::new($false))
}
