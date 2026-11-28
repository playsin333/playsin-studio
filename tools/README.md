# Игровые шаблоны и проверки

Здесь лежит код, который выполняется в игровой панели Panorama, и скрипты подготовки ресурсов. За открытие меню «Фон», выбор номера и возврат к автоматике отвечает [live_scenes.js](live_scenes.js). Данные о своей завершённой игре читает [live_match.js](live_match.js).

После правки игрового переключателя запустите из корня репозитория:

```powershell
python tools/prepare_live_scenes.py "<папка Dota 2>/game/dota/pak01_dir.vpk"
node tools/test-live-scenes.mjs
```

Генератор читает штатный архив Dota и обновляет шаблоны в `designer`. Проверка воспроизводит выбор по герою и времени, закрепление ручного фона и возврат к текущему правилу.

Остальные тесты охватывают локальный журнал, перенос тем, звуковые ресурсы и состав игрового ZIP. Запустить все из PowerShell:

```powershell
Get-ChildItem tools/test-*.mjs | ForEach-Object {
    node $_.FullName
    if ($LASTEXITCODE) { throw $_.Name }
}
```
