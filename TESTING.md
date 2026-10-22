# Что должно быть проверено, чтобы считать cleantify-mcp рабочим

Пакет — открытый MCP-слой над REST `https://cleantify.ru/api/v1`, как у
Exa/Jina/Firecrawl. Бэкенда, кабинета, квот и инфраструктуры здесь нет.
Хостируемый `https://cleantify.ru/mcp` живёт в закрытом сервисе и не меняется.

Источник контракта — код сервиса на теге `pre-cleantify-mcp-2026-10-22`
(`frontend/server/rest.ts`, `commands.ts`, `mcp.ts`), не устаревший
`docs/contracts/api-v1.md`.

## A. Пакет, офлайн (локальный HTTP-стенд на 127.0.0.1, без сети и денег)

1. `tools/list` отдаёт ровно `web_search`, `web_fetch`, `web_results`,
   `image_search`; схемы, описания и аннотации совпадают с сервисом.
2. Маршруты REST:
   - `web_results` → `POST /api/v1/search`;
   - `web_fetch` → `POST /api/v1/fetch`;
   - `web_search` → `POST /api/v1/search-and-fetch`, `limit` и `fetch_count`
     равны `limit` инструмента (по умолчанию 3);
   - `image_search` → `POST /api/v1/images`.
   Аргументы уходят без изменений, кроме правила `web_search`.
3. Каждый запрос несёт `Authorization: Bearer <ключ>` и
   `Content-Type: application/json`, не несёт `Origin`.
4. Ответ сервиса уходит клиенту как есть: JSON в `content[0].text` и в
   `structuredContent`; `isError` только при `status: "failed"`. Ошибки HTTP
   с JSON-телом сервиса (401, 429, 503 `service_paused`) — тот же путь.
5. Сеть упала, таймаут, не-JSON ответ → `status: "failed"`, безопасный код,
   без текста исключения.
6. Отмена вызова клиентом прерывает HTTP-запрос. Предел ожидания — 260 с.
7. Неизвестный инструмент → ошибка без запроса в сеть.
8. Запуск без `CLEANTIFY_API_KEY` или с ключом не формата `ct_` + 43 символа →
   понятное сообщение в stderr, код выхода ≠ 0, ключ не печатается.
9. `CLEANTIFY_API_URL` (по умолчанию `https://cleantify.ru`): только HTTPS;
   `http` — только для `127.0.0.1`/`localhost`. Без логина, query, hash.
10. stdout содержит только протокол MCP. Ключ не попадает ни в stdout, ни в
    stderr, ни в результаты.
11. Без `CLEANTIFY_API_KEY` ключ читается из `~/.config/cleantify/api-key`:
    обычный файл (не ссылка), ≤ 4096 байт, права без доступа группе и
    остальным (иначе отказ с подсказкой `chmod 600`). Переменная важнее файла.
    Причина: клиенты не обязаны передавать stdio-процессу окружение (Agent
    Plugins §9.1), SDK-клиенты пропускают только белый список переменных.

## B. Манифесты, офлайн

1. `plugin.json`, `mcp.json` проходят JSON Schema Agent Plugins 1.0.0.
   В `mcp.json` нет `headers`, `env` с секретами и клиентских полей: лишнее
   поле в записи сервера заставляет строгий клиент её пропустить (§7.2).
   Поэтому `extensions["com.openai"].auth` из документации Codex не кладём.
2. `server.json` проходит схему MCP Registry 2025-12-11.
3. `skills/*/SKILL.md`: `name` совпадает с папкой, `description` ≤ 1024.
4. Версия совпадает во всех манифестах, `package.json` и `src/index.ts`;
   `mcp.json` запускает ровно эту версию пакета.
6. `.claude-plugin/plugin.json`: ключ — `userConfig` с `sensitive: true`,
   заголовок `Bearer ${user_config.api_key}`; `gemini-extension.json`:
   `settings` с `sensitive: true`. URL везде `https://cleantify.ru/mcp`.
5. В репо нет ничего похожего на ключ (`ct_[A-Za-z0-9_-]{43}`).

## C. Живые проверки против прода (нужен тестовый ключ, без платного Yandex)

1. `web_fetch` реальной страницы → `succeeded`, есть Markdown. Расходует
   квоту чтений, Yandex не вызывает.
2. `web_results` → `failed` / `service_paused`, пока на сервере нет ключа Yandex.
   Платный поиск не запускать без слова Валентина.
3. `tools/list` пакета совпадает с `tools/list` прода.
4. Claude Code: локальный marketplace → `claude plugin install` с
   `--scope local`; ключ через `userConfig` (sensitive); сервер подключён,
   `web_fetch` отвечает. Отдельно — вариант stdio через пакет.
5. Codex: `codex plugin marketplace add ./` + `codex plugin add` с отдельным
   `CODEX_HOME`; хостируемый URL с `bearer_token_env_var` и stdio-вариант.
   Выяснить: спрашивает ли CLI ключ по `extensions["com.openai"].auth`,
   передаёт ли клиент переменные окружения stdio-процессу.

## Не проверяется здесь

Платный поиск Yandex, публикация в GitHub/npm/MCP Registry — только по слову
Валентина. Cursor, Gemini CLI, VS Code — README без живой проверки, пока не
решено иное.

## Как запускать

- A и B: `npm run check` (типы, тесты по исходникам, сборка, тесты по `dist`).
- Манифест Claude Code: `claude plugin validate .` — для подачи в каталог
  Claude ещё нужны иконка и `privacyPolicyUrl` (ждут политики ПДн).
- C: вручную с тестовым ключом в `~/.api-keys/cleantify-plugin-test.key`.

## Результаты 22.10.2026 (прод `https://cleantify.ru`, тестовый ключ)

| Проверка | Результат |
| --- | --- |
| A, B — `npm run check` | 40/40 по исходникам и по `dist` |
| `claude plugin validate .` | PASS (для каталога Claude нет иконки и `privacyPolicyUrl`) |
| C1 `web_fetch` через пакет — `scripts/live-check.ts` | `succeeded` |
| C2 `web_results` | Не запускалась: если на сервере появился ключ Yandex, это платный вызов. Путь ошибки покрыт A4 |
| C3 `tools/list` пакета = хостируемого | совпадает |
| C4 Claude Code 2.1.308: marketplace из папки, `install --scope local --config api_key=…` | сервер `plugin:cleantify:cleantify` подключён; `claude -p` вызвал `mcp__plugin_cleantify_cleantify__web_fetch`, успех |
| C5 Codex 0.162.1: `plugin marketplace add` + `plugin add`, отдельный `CODEX_HOME` | читает корневые `plugin.json`/`mcp.json` (Agent Plugins). `npx` не проверен — пакета нет в npm; с `node ${PLUGIN_ROOT}/dist/index.js` и ключом в `~/.config/cleantify/api-key` `codex exec` вызвал `mcp__cleantify__web_fetch` → `succeeded` |
| Cursor agent 2026.10.16: `.cursor/mcp.json` из README, `${env:CLEANTIFY_API_KEY}` | `ready`, 4 инструмента; в stream-json `mcpToolCall` завершён, `status: succeeded` |

| npm `cleantify-mcp@0.1.0` через `npx` (чистый кэш) — `CLEANTIFY_LIVE_PACKAGE=cleantify-mcp@0.1.0 npm run check:live` | C1 `succeeded`, C3 совпадает |
| Claude Code: `claude plugin marketplace add valentinavdeev/cleantify-mcp` из GitHub | подключён, `web_fetch` → `succeeded`; Валентин поставил себе так же |

## Ещё не проверено вживую

- Codex: установка из GitHub с настоящим `npx` (проверено с `node dist/index.js`).
- Gemini CLI, VS Code и прочие клиенты Agent Plugins — клиентов нет на машине.
- Windows.
