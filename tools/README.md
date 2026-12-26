# Игровые шаблоны и проверки Studio 2.1.4

## Dota 2

Здесь лежит код, который выполняется в игровой панели Panorama, и скрипты подготовки ресурсов. За открытие меню «Фон», выбор номера и возврат к автоматике отвечает [live_scenes.js](live_scenes.js). Данные о своей завершённой игре читает [live_match.js](live_match.js).

После правки скриптов игровых сцен или виджетов обновите оба шаблона и запустите проверки из корня репозитория. Достаточно локальных файлов Studio.

```powershell
python tools/prepare_live_scenes.py --scripts-only
node tools/test-live-scenes.mjs
node tools/test-match-widgets.mjs
```

### Обновление лобби после патча

Для регенерации используйте копию репозитория и полный комплект частей штатного `game/dota/pak01_dir.vpk`. Откройте PowerShell в корне исходников и укажите путь к архиву. Скрипты читают клиент и записывают результат в `designer/assets` и `designer/modules`. Для миниатюр нужен FFmpeg с поддержкой DDS и WebP. Если FFmpeg отсутствует в PATH, передайте путь к нему параметром `--ffmpeg` в последней команде генерации.

```powershell
$vpk = Read-Host 'Полный путь к game/dota/pak01_dir.vpk'
foreach ($script in 'prepare_layout', 'prepare_live_scenes', 'prepare_dashboard_movie') {
    python "tools/$script.py" $vpk
    if ($LASTEXITCODE) { throw $script }
}
python tools/prepare_live_scenes.py --scripts-only
if ($LASTEXITCODE) { throw 'Ошибка подготовки скриптов' }
python tools/prepare_clear_nav.py
if ($LASTEXITCODE) { throw 'Ошибка подготовки прозрачной навигации' }
python tools/prepare_lobby_cards.py $vpk
if ($LASTEXITCODE) { throw 'Ошибка подготовки афиш' }
node tools/test-lobby-cards.mjs
if ($LASTEXITCODE) { throw 'Ошибка проверки лобби' }
node tools/test-play-panel.mjs
```

Для Dota 7052 генератор проверяет исходные размеры афиш Dark Carnival и Trove of Terror. Если состав или высота афиш изменились, сверьте их с [моделью карточек](../designer/lobby-cards.js) и поправьте генератор до пересборки. В старом формате проекта сохраняются три записи. [Проверка лобби](test-lobby-cards.mjs) охватывает перенос старых сцен и тем, обычную сборку, прозрачную навигацию и смену сцен в игре. Проверки в клиенте описаны в [инструкции](../docs/INSTALL-TEST.md#dota-2).

### Локальные тесты

Разбор локального файла последнего матча и кэш изображений можно проверить отдельно на синтетических данных. Команды для Windows PowerShell

```powershell
$exe = Join-Path $env:TEMP ('Playsin-match-test-' + [guid]::NewGuid() + '.exe')
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /out:$exe /r:System.Drawing.dll /r:System.Web.Extensions.dll desktop\MatchHistory.cs desktop\MatchWidgetCache.cs tools\test-match-history.cs
if ($LASTEXITCODE) { throw 'Ошибка сборки теста' }
& $exe
```

Остальные тесты охватывают локальный журнал, перенос тем, звуковые ресурсы и состав игрового ZIP. Все тесты Dota 2 на Node.js можно запустить из PowerShell.

```powershell
Get-ChildItem tools/test-*.mjs | ForEach-Object {
    node $_.FullName
    if ($LASTEXITCODE) { throw $_.Name }
}
```

## CS2

[Инструкция по сборке и тестам](../cs2/README.md#проверки) охватывает каталог игроков, предпросмотр, лобби, рабочее пространство, установку и восстановление. Скрипт `panorama.py` используется обеими играми. После правок в нём проверьте оба набора тестов.

[Проверка интерфейса вручную](../docs/INSTALL-TEST.md) · [Диагностика установки](../docs/TROUBLESHOOTING.md)

## Проверка обновления Windows

На Windows из корня репозитория запустите проверку с доверенным EXE предыдущего выпуска и подготовленным ZIP. Для версии 2.1.4 команда выглядит так.

~~~powershell
.\tools\test-release.ps1 -PreviousExe .\release-2.1.3\PlaysinStudio.exe -Package .\Playsin-Studio-2.1.4-win-x64.zip
~~~

Тест передаёт ZIP обновлятору предыдущего выпуска через локальный обработчик HTTP. Сеть, реальные профили и запуск игры не нужны. Проверяются имя архива, SHA-256, распаковка, выбор новой версии после активации и отсутствие повторного перехода на саму себя. Работа с опубликованным релизом проверяется отдельно.

## Перевод Балагана

Команда `.\tools\test-carnival-translation.ps1` проверяет обработку перевода на тестовых данных. С параметром `-Archive` можно добавить локальный ZIP BattlePass. Параметр `-DotaPath` указывает папку клиента для чтения актуальных текстов. Чтобы сохранить собранные пакеты вне игры, передайте `-Export` с путём к новой папке.
