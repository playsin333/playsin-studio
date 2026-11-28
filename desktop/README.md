# Приложение Windows

[Studio.cs](Studio.cs) создаёт окно WebView2, значок в трее и связывает действия редактора с файловой системой. Из этого каталога собирается `PlaysinStudio.exe`.

- [PackInspection.cs](PackInspection.cs) проверяет структуру игрового ZIP, ресурсы VPK и ссылки сцен на видеофайлы.
- [MenuBackup.cs](MenuBackup.cs) управляет резервной копией пакета в слоте установки.
- [ProjectRemoval.cs](ProjectRemoval.cs) используется при снятии установленного оформления.
- [ItemInstallDownload.cs](ItemInstallDownload.cs) распознаёт сборки, созданные редактором для установки.

[Инструкция по сборке EXE](../docs/GUIDE.md#сборка-исходников)
