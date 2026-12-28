# Интерфейс Dota 2 и общая навигация в 2.3.1

В [customize.html](customize.html) находятся страницы Dota 2. [app.js](app.js) управляет проектом, лобби и экспортом. При сборке с обеими играми [build.ps1](../build.ps1) копирует файлы [интерфейса CS2](../cs2/ui) в `www/cs2` и подключает его к общей странице. Переключатель игр и поиск находятся в [studio-shell.js](../cs2/ui/studio-shell.js) и [search.js](../cs2/ui/search.js).

| Задача | Где искать |
| --- | --- |
| Афиши Dota 7052 и координаты | [lobby-cards.js](lobby-cards.js), [lobby-layers.js](lobby-layers.js) |
| Избранные фоны и порядок кнопок в игре | [background-shelf.js](background-shelf.js), [background-choices.js](background-choices.js) |
| Снимки и автоматический выбор сцены | [scene-library.js](scene-library.js), [scene-rules.js](scene-rules.js), [live-scenes.js](live-scenes.js) |
| Список модов, переключение и сравнение | [installed-mods.js](installed-mods.js), [InstalledModsManager.cs](../desktop/InstalledModsManager.cs), [InstalledCatalog.cs](../desktop/InstalledCatalog.cs) |
| Состав проекта и прозрачность панелей | [features.js](features.js), [transparent-lobby.js](transparent-lobby.js), [проверка автосмены](../tools/test-transparency.mjs) |
| Личные темы, избранное и перенос компонентов | [themes.js](themes.js), [theme-parts.js](theme-parts.js), [работа с файлами](../docs/GUIDE.md#мои-темы) |
| Сравнение лобби и восстановление черновика | [comparison.js](comparison.js), [resume.js](resume.js) |
| Локальная диагностика | [studio-tools.js](studio-tools.js) |
| Виджеты, расстановка и музыка | [widgets.js](widgets.js), [widget-editor.js](widget-editor.js), [music-widget.js](music-widget.js) |
| Герои, способности и надписи | [heroes.js](heroes.js), [hero-text.js](hero-text.js), [abilities-pack.js](abilities-pack.js) |
| Иконки предметов и портреты | [items.js](items.js), [portrait.js](portrait.js) |
| Звуки и реплики | [sounds.js](sounds.js), [hero-voices.js](hero-voices.js) |
| Игровой ZIP и перенос проекта | [pack.js](pack.js), [transfer.js](transfer.js) |

Формат `.dotastudio` сохраняет три записи афиш для совместимости со старыми сценами и темами. В редакторе и обоих режимах экспорта используйте `activeCards`. Индекс 0 соответствует Trove of Terror, индекс 1 — Dark Carnival. Слот 2 хранится только в данных проекта. Файлы фонов прежних тем нужны для чтения старых проектов.

[Проверки и подготовка шаблонов](../tools/README.md) · [Происхождение материалов](../docs/ASSETS.md)
