# Игровые шаблоны и проверки

Здесь лежит код, который выполняется в игровой панели Panorama, и скрипты подготовки ресурсов. За открытие меню «Фон», выбор номера и возврат к автоматике отвечает [live_scenes.js](live_scenes.js). Данные о своей завершённой игре читает [live_match.js](live_match.js).

После правки скриптов игровых сцен или виджетов обновите оба шаблона и запустите проверки из корня репозитория. Достаточно локальных файлов Studio.

```powershell
python tools/prepare_live_scenes.py --scripts-only
node tools/test-live-scenes.mjs
node tools/test-match-widgets.mjs
```

Для обновления самой разметки и стиля лобби после патча передайте генератору путь к `game/dota/pak01_dir.vpk` вместо `--scripts-only`. Для этого нужны соответствующие части архива Dota.

Разбор локального файла последнего матча и кэш изображений можно проверить отдельно на синтетических данных. Команды для Windows PowerShell

```powershell
$exe = Join-Path $env:TEMP ('Playsin-match-test-' + [guid]::NewGuid() + '.exe')
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /out:$exe /r:System.Drawing.dll /r:System.Web.Extensions.dll desktop\MatchHistory.cs desktop\MatchWidgetCache.cs tools\test-match-history.cs
if ($LASTEXITCODE) { throw 'Ошибка сборки теста' }
& $exe
```

Остальные тесты охватывают локальный журнал, перенос тем, звуковые ресурсы и состав игрового ZIP. Запустить все из PowerShell:

```powershell
Get-ChildItem tools/test-*.mjs | ForEach-Object {
    node $_.FullName
    if ($LASTEXITCODE) { throw $_.Name }
}
```
