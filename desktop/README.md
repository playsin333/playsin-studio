# Приложение Windows

[Studio.cs](Studio.cs) создаёт окно WebView2 и значок в трее, обрабатывает сообщения редактора и работает с файлами. [StudioInterface.cs](StudioInterface.cs) отвечает за встроенный интерфейс, [StudioUpdates.cs](StudioUpdates.cs) — за обновления. Точка входа готовой программы — `PlaysinStudio.exe`.

## Dota 2

| Задача | Исходники |
| --- | --- |
| Проверка состава игрового ZIP и ресурсов VPK | [PackInspection.cs](PackInspection.cs), [ItemInstallDownload.cs](ItemInstallDownload.cs) |
| Резервная копия и снятие оформления | [MenuBackup.cs](MenuBackup.cs), [ProjectRemoval.cs](ProjectRemoval.cs) |
| История матчей и изображения виджетов | [MatchHistory.cs](MatchHistory.cs), [MatchWidgetCache.cs](MatchWidgetCache.cs) |
| Фоны из GridStudio и музыка Windows | [GridStudioBackground.cs](GridStudioBackground.cs), [MusicBackground.cs](MusicBackground.cs) |
| Диктор и реплики героев | [AnnouncerSounds.cs](AnnouncerSounds.cs), [VoicePreview.cs](VoicePreview.cs) |
| События и перевод | [CarnivalTranslation.cs](CarnivalTranslation.cs), [CarnivalData.cs](CarnivalData.cs) |
| Остановка службы предыдущих версий при отключении старой сборки | [LegacyCandy.cs](LegacyCandy.cs) |

## CS2

Полная сборка добавляет к `desktop/*.cs` три файла из каталога `cs2`. [Cs2Local.cs](../cs2/Cs2Local.cs) связывает интерфейс с локальным движком, находит игру и работает с CFG. [Graphics.cs](../cs2/Graphics.cs) отвечает за параметры видео. [Recovery.cs](../cs2/Recovery.cs) создаёт и проверяет копии настроек профиля.

[Сборка обеих игр](../cs2/README.md) · [Сборка только Dota 2](../docs/GUIDE.md#сборка-исходников) · [Проверки](../tools/README.md)
