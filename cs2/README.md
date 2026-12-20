# Сборка Playsin Studio с CS2

Готовая версия для Windows x64 включает среду Python, FFmpeg и FFprobe. Для её запуска достаточно распаковать архив целиком. [Как настроить игры](../docs/GUIDE.md).

## Из исходников

Сборка использует Windows x64, полную установку Python 3.12 x64 с python.org и стандартные требования [основного проекта](../docs/GUIDE.md#сборка-исходников). Команды выполняются из корня репозитория в PowerShell. Загрузки нужны только при подготовке сборки.

```powershell
New-Item -ItemType Directory -Force .build | Out-Null
python -m pip install --only-binary=:all: --target .build\cs2-deps numpy==2.5.4 lz4==4.4.5 ispc_texcomp==1.0.1
Invoke-WebRequest -Uri 'https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip' -OutFile .build\ffmpeg-9.1-essentials_build.zip
.\cs2\build-local.ps1 -Public -Destination release-2.1.2
```

Скрипт проверяет SHA-256 архива FFmpeg и шаблонов. Нужен новый выходной каталог. Для отдельного тестового профиля запустите команду без `-Public` с другим каталогом. Дополнительный флаг `-Prewarm` только для такой сборки создаёт четыре варианта Paris заранее. В общем выпуске сцены собираются по запросу.

- `resources` содержит два фрагмента отрисовки оружия, отдельные слои меню со скриншотов CS2, стандартные аватары, второй ролик и шаблоны для сборки сцены. Исходные кадры игроков не требуются. Файл Paris берётся из `designer/assets/milana.webm`.
- `engine` отвечает за импорт, локальную сборку, проверку, постоянную установку и ручное восстановление. Рабочие файлы пользователя лежат в `%LOCALAPPDATA%\DotaStudio\CS2`. Для тестовой сборки используется отдельный профиль `PlaysinStudio-CS2`.
- `ui` содержит страницы редактора. Приложение само находит библиотеки Steam. Поддерживаемые версия и контрольные суммы записаны в `engine/session.py`. Не меняйте их без проверки совместимости в отдельном окружении.
- `build.ps1` в корне без дополнительных параметров собирает редактор Dota 2 отдельно.

## Проверки

```powershell
node cs2/test_players.mjs
node cs2/test_preview.mjs
node cs2/test_lobby.mjs
node cs2/test_workspace.mjs
python -I -B -X utf8 cs2/test_session.py release-2.1.2/CS2
```

Тесты установки, замены и восстановления работают с временными файлами. Ни один из этих запусков не открывает игру.
