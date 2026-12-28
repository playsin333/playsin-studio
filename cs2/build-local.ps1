param(
    [switch]$Prewarm,
    [switch]$EngineOnly,
    [switch]$WithHeroMixer,
    [switch]$Public,
    [string]$Destination="release",
    [string]$FfmpegZip=".build\ffmpeg-9.1-essentials_build.zip",
    [string]$Dependencies=".build\cs2-deps"
)
$ErrorActionPreference="Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
$dest = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
$engine = Join-Path $dest 'CS2'
if($Public -and $Prewarm){throw "Do not ship personal scene caches."}
if($Public -and (Test-Path -LiteralPath $dest)){throw "Use a new empty output path for the public package."}
New-Item -ItemType Directory -Force -Path $engine | Out-Null
python -I -B -X utf8 cs2\prepare.py $engine $FfmpegZip $Dependencies
if($LASTEXITCODE){throw "CS2 preparation failed"}
if($Prewarm){
    & "$engine\py\python.exe" -I -B "$engine\worker.py" prewarm
    if($LASTEXITCODE){throw "Prewarm failed"}
    if(Test-Path -LiteralPath "$engine\templates\linear-clean.vpk"){
        & "$engine\py\python.exe" -I -B "$engine\worker.py" prewarm-linear
        if($LASTEXITCODE){throw "Linear prewarm failed"}
    }
}
if(!$EngineOnly){
    & .\build.ps1 -Cs2Local:(!$Public) -WithCs2:$Public -WithHeroMixer:$WithHeroMixer -OutputDirectory $dest
    if($LASTEXITCODE){throw "Preview build failed"}
}
