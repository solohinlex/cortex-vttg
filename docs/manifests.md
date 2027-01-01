# Манифесты по версиям

Основной манифест установки — [`main/system.json`](../system.json): он всегда указывает
на последнюю выпущенную версию и используется для обычной установки/обновления.

Каждый релизный тег хранит свой неизменяемый `system.json`, доступный по URL тега.
Список ниже нужен для отката и для установки на старые версии VTTG, если контракт
хоста менялся без обратной совместимости. Старые строки и теги не удаляются.

## Список манифестов

| Версия | Манифест версии (тег) | `hostContract` | Совместимость VTTG (min / verified) | Архив |
| --- | --- | --- | --- | --- |
| 0.8.1 | [v0.8.1](https://raw.githubusercontent.com/solohinlex/cortex-vttg/v0.8.1/system.json) | 2.15.0 | 1.0.225 / 1.0.225 | [cortex-prime-0.8.1.zip](https://github.com/solohinlex/cortex-vttg/releases/download/v0.8.1/cortex-prime-0.8.1.zip) |
| 0.8.0 | [v0.8.0](https://raw.githubusercontent.com/solohinlex/cortex-vttg/v0.8.0/system.json) | 2.9.0 | 1.0.137 / 1.0.137 | [cortex-prime-0.8.0.zip](https://github.com/solohinlex/cortex-vttg/releases/download/v0.8.0/cortex-prime-0.8.0.zip) |
| 0.7.1 | [v0.7.1](https://raw.githubusercontent.com/solohinlex/cortex-vttg/v0.7.1/system.json) | 2.9.0 | 1.0.137 / 1.0.137 | [cortex-prime-0.7.1.zip](https://github.com/solohinlex/cortex-vttg/releases/download/v0.7.1/cortex-prime-0.7.1.zip) |
| 0.7.0 | [v0.7.0](https://raw.githubusercontent.com/solohinlex/cortex-vttg/v0.7.0/system.json) | 2.9.0 | 1.0.137 / 1.0.137 | [cortex-prime-0.7.0.zip](https://github.com/solohinlex/cortex-vttg/releases/download/v0.7.0/cortex-prime-0.7.0.zip) |
| 0.6.1 | [v0.6.1](https://raw.githubusercontent.com/solohinlex/cortex-vttg/v0.6.1/system.json) | 2.9.0 | 1.0.137 / 1.0.137 | [cortex-prime-0.6.1.zip](https://github.com/solohinlex/cortex-vttg/releases/download/v0.6.1/cortex-prime-0.6.1.zip) |
| 0.6.0 | [v0.6.0](https://raw.githubusercontent.com/solohinlex/cortex-vttg/v0.6.0/system.json) | 2.9.0 | 1.0.137 / 1.0.137 | [cortex-prime-0.6.0.zip](https://github.com/solohinlex/cortex-vttg/releases/download/v0.6.0/cortex-prime-0.6.0.zip) |

## Правила ведения

- Каждый релиз добавляет строку в таблицу и сохраняет свой тег `vX.Y.Z` и архив в
  GitHub Release; старые строки не переписываются и не удаляются.
- `main/system.json` всегда указывает на последнюю версию; для старой версии нужно
  использовать манифест по её тегу (`.../vX.Y.Z/system.json`).
- При критическом изменении `hostContract` или `compatibility` без обратной
  совместимости:
  - выпускается новая версия (не переиспользуя номер старой);
  - старый тег, его `system.json` и архив остаются доступными;
  - в таблицу добавляется новая строка с новыми `hostContract`/`compatibility`,
    а старые строки сохраняют прежние значения;
  - в release notes новой версии явно указывается несовместимость и ссылка на
    манифест подходящей старой версии.
- Теги `v*` защищены правилами репозитория от удаления и перезаписи; ассеты релизов
  удаляются только в экстренном случае (утечка/повреждение/компрометация) с записью
  причины в release notes.
