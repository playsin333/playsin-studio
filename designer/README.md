# Интерфейс Dota 2 и общая навигация

В [customize.html](customize.html) находятся страницы Dota 2. [app.js](app.js) управляет проектом, лобби и экспортом. При сборке с обеими играми [build.ps1](../build.ps1) копирует файлы [интерфейса CS2](../cs2/ui) в `www/cs2` и подключает его к общей странице. Переключатель игр и поиск находятся в [studio-shell.js](../cs2/ui/studio-shell.js) и [search.js](../cs2/ui/search.js).

| Задача | Где искать |
| --- | --- |
| Фоны в игре и порядок кнопок | [background-choices.js](background-choices.js) |
| Снимки и автоматический выбор сцены | [scene-library.js](scene-library.js), [scene-rules.js](scene-rules.js), [live-scenes.js](live-scenes.js) |
| Готовые темы и выбор компонентов | [starter-themes.js](starter-themes.js), [theme-parts.js](theme-parts.js) |
| Виджеты, расстановка и музыка | [widgets.js](widgets.js), [widget-editor.js](widget-editor.js), [music-widget.js](music-widget.js) |
| Герои, способности и надписи | [heroes.js](heroes.js), [hero-text.js](hero-text.js), [abilities-pack.js](abilities-pack.js) |
| Иконки предметов и рамка HUD | [items.js](items.js), [hud.js](hud.js) |
| Звуки и реплики | [sounds.js](sounds.js), [hero-voices.js](hero-voices.js) |
| Игровой ZIP и перенос проекта | [pack.js](pack.js), [transfer.js](transfer.js) |

[Проверки и подготовка шаблонов](../tools/README.md) · [Происхождение материалов](../docs/ASSETS.md)
