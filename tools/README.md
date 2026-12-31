# Игровые шаблоны и проверки Studio 2.3.5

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

## Проверка установленных модов

Запустите `.\tools\test-installed-mods.ps1` после первой сборки. Скрипт создаёт тестовые VPK и временный профиль, проверяет установку VPK, защиту слотов, конфликты, применение и откат профиля, восстановление из корзины и команды интерфейса.

Запустите `node tools/test-transparency.mjs`, чтобы проверить прозрачность при автосмене сцен. Тест меняет настройки в памяти и проверяет состав игрового ZIP до включения, после включения и после отключения прозрачности профиля.

Скрипт `tools/package_studio.py` сверяет интерфейс внутри EXE с файлами `designer` и `cs2/ui`, проверяет документацию, файлы движка CS2 и контрольные суммы моделей. Если после сборки исходники поменялись, пересоберите приложение перед упаковкой.

Для проверки всех 256 отдельных вариантов героев запустите `.\tools\test-hero-mixer.ps1 -Game $game -AllHeroes -Packs $packs`. Укажите корень установленной Dota 2 и каталог локальных пакетов текущей версии. Тест сравнивает файлы с эталонами, включая отдельный эффект Io и материалы Tidehunter. Внешний вид проверяется отдельно в клиенте.

Для проверки перехода на V9c укажите каталоги с пакетами V8 в `$previous`, V9 в `$originalV9`, V9b в `$v9b` и V9c в `$packs`. В каждом нужны `wearables.json` и папки `io` и `verity`, каждая со своими `pak03_dir.vpk`, `models.json` и `build.json`. Из корня проекта выполните команды ниже. Первая обновит локальные данные и эталонные хэши в `desktop/HeroMixerPacks.cs` после проверки обоих пакетов. Вторая проверит обновление и откат полных и смешанных наборов в отдельной временной папке. Для повторной проверки данных без изменений замените `--update-references` на `--verify-only`.

```powershell
python -B tools/prepare_hero_mixer.py "$game/game/dota/pak01_dir.vpk" --packs "$packs" --update-references
./tools/test-hero-mixer.ps1 -Game $game -AllHeroes -Packs $packs -PreviousPacks $previous -OriginalV9 $originalV9 -V9b $v9b
```

Для V9 и V9b тест проверяет, что Studio предлагает обновление только наборам с Фернандо на Tidehunter или Io либо с любым из двух стилей на Tiny или Bex & Bogg. Он сравнивает файлы остальных героев и проверяет, что модель рыбы с исправленным хватом попадает только в наборы с Фернандо на Tidehunter. Для неизменившихся наборов проверяется сохранение файлов и возможности отката.

## Проверка обновления Windows

На Windows из корня репозитория запустите проверку с доверенным EXE предыдущего выпуска и подготовленным ZIP. Для версии 2.3.5 команда выглядит так.

~~~powershell
.\tools\test-release.ps1 -PreviousExe .\release-2.3.4\PlaysinStudio.exe -Package .\Playsin-Studio-2.3.5-win-x64.zip
~~~

Тест передаёт ZIP обновлятору предыдущего выпуска через локальный обработчик HTTP. Сеть, реальные профили и запуск игры не нужны. Проверяются имя архива, SHA-256, распаковка, выбор новой версии после активации и отсутствие повторного перехода на саму себя. Работа с опубликованным релизом проверяется отдельно.

## Перевод Балагана

Тест `node tools/test-carnival-panel.mjs` проверяет карточку перевода и действия с панелью «Играть». В `tools/test-installed-mods.ps1` входят проверки старых шаблонов, сохранности перевода, замены и отката pak02. При запуске с параметром `-CopyFrom` восстановление проверяется на копии установленного пакета, если он содержит известную старую панель.

Команда `.\tools\test-carnival-translation.ps1` проверяет обработку перевода на тестовых данных. С параметром `-Archive` можно добавить локальный ZIP BattlePass. Параметр `-DotaPath` указывает папку клиента для чтения актуальных текстов. Чтобы сохранить собранные пакеты вне игры, передайте `-Export` с путём к новой папке.
