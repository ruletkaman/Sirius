# Sirius Lab

Статический учебный макет на HTML, CSS и JavaScript. В нём можно отправить текст, вставить изображения из буфера обмена, раскрыть и скопировать ответ. Демонстрация работает локально и на GitHub Pages.

## Запуск в VS Code

1. Откройте папку проекта в VS Code. Если вы скачали проект и `config.js` отсутствует, скопируйте `config.example.js` под именем `config.js`.
2. Откройте **Терминал → Новый терминал**. Запустите `python -m http.server 8000 --bind 127.0.0.1`. Если Windows не находит `python`, попробуйте `py -m http.server 8000 --bind 127.0.0.1`.
3. Откройте [http://localhost:8000/](http://localhost:8000/) и введите демонстрационный PIN `1234`.
4. Наберите запрос или вставьте скриншот в поле через **Ctrl+V**. Кнопка **Вставить** использует буфер обмена, если браузер дал разрешение. Зелёная галочка означает прикреплённое изображение. Нажмите на неё, чтобы удалить изображение.
5. Нажмите **Решить**, затем **Показать ответ** или **Скопировать ответ**. Для остановки локального запуска нажмите **Ctrl+C** в терминале.

Тестовый режим возвращает пример ответа, а текст и изображения остаются в текущей вкладке. Для копирования и чтения буфера кнопкой открывайте сайт на localhost или по HTTPS.

Все русские надписи редактируются в `index.html`. Обычные подписи меняйте в самих элементах. Сообщения обработки и ошибок находятся в блоке `russian-messages`. Английский перевод находится в `app.js`, оформление — в `style.css`. После сохранения обновите страницу в браузере.

## Подключение Cloudflare Worker

1. Создайте ключ в Yandex AI Studio для сервисного аккаунта с ролью `ai.languageModels.user`. Скопируйте идентификатор каталога. [Ключ AI Studio](https://aistudio.yandex.ru/ru/docs/ai-studio/operations/get-api-key)
2. В `worker/wrangler.toml` укажите каталог в `YANDEX_FOLDER_ID`. В `ALLOWED_ORIGINS` замените `https://sirius.example.com` на точный origin своего домена. Используйте схему и домен без пути и завершающего слеша. Для проверки с GitHub Pages можно добавить `https://ИМЯ.github.io` через запятую. Уберите localhost из списка после проверки, если он больше не нужен.
3. В аккаунте Cloudflare используйте Workers Free. Из корня проекта выполните команды ниже. Wrangler запросит значение ключа интерактивно при добавлении секрета.

```powershell
cd worker
npx wrangler login --device
npx wrangler deploy
npx wrangler secret put YANDEX_API_KEY
```

4. В `config.js` укажите полный адрес из вывода Wrangler, например `https://sirius-lab-api.ИМЯ.workers.dev/v1/responses`, в поле `endpoint`. Установите `testMode: false`. Публичный `config.js` может содержать URL Worker, демонстрационный PIN и настройки интерфейса. Настоящий ключ хранится в [Cloudflare Secrets](https://developers.cloudflare.com/workers/configuration/secrets/).
5. Откройте сайт с разрешённого адреса, отправьте короткий текст, затем запрос с двумя изображениями. В DevTools запросы `OPTIONS` и `POST` должны идти на Worker. Проверьте, что заголовок `Access-Control-Allow-Origin` совпадает с адресом сайта.

Worker использует Qwen3.6 35B и передаёт вложения в одном запросе. Лимит тела запроса Worker составляет **8 МиБ вместе с Base64 и текстом**, чтобы ограничить расход памяти при разборе JSON на бесплатном тарифе. Действуют также лимиты модели и аккаунта. [Лимиты Workers Free](https://developers.cloudflare.com/workers/platform/limits/) · [Тарифы Yandex AI Studio](https://aistudio.yandex.ru/ru/docs/ai-studio/pricing)

CORS управляет доступом из браузеров. Запросы вне браузера могут подставить разрешённый `Origin`, а PIN сайта проверяется на клиенте. Запросы к Яндексу расходуют квоту и тарифицируются отдельно от Cloudflare.

## Публикация на GitHub Pages

1. Создайте на GitHub публичный репозиторий, например `sirius-lab`.
2. Через **Add file → Upload files** загрузите в корень репозитория `index.html`, `style.css`, `app.js`, `api.js`, `auth.js`, `answer.js`, папку `assets` и `README.md`. Загрузите также `config.example.js` и создайте из него публичный `config.js` с адресом Worker и выключенным `testMode` для реальной генерации, либо с включённым `testMode` для демонстрации. Сохраните изменения в ветку `main`. Если загружаете через Git, `.gitignore` пропускает локальный `config.js`. Для публичной копии создайте `config.js` через редактор файлов GitHub.
3. Откройте **Settings → Pages**. В **Source** выберите **Deploy from a branch**, затем `main` и `/(root)`. Нажмите **Save**.
4. Когда сборка завершится, откройте ссылку из **Settings → Pages**. Для репозитория проекта адрес имеет вид `https://ИМЯ.github.io/sirius-lab/`. [Настройка источника публикации](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

Посетители могут прочитать опубликованный `config.js`, включая PIN и любые ключи в нём. `.gitignore` действует лишь при добавлении локального файла в Git. PIN служит демонстрацией, состояние входа хранится в браузере 24 часа.

### Собственный домен и HTTPS

1. В **Settings → Pages → Custom domain** сохраните ваш домен. При публикации из ветки GitHub создаст файл `CNAME`.
2. В панели DNS вашего регистратора добавьте запись для выбранного типа домена. В `ИМЯ.github.io` подставьте имя владельца репозитория.

| Адрес | Тип и имя записи | Значения |
| --- | --- | --- |
| `example.com` | `A`, `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` |
| `example.com` с IPv6 | `AAAA`, `@` | `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153` |
| `www.example.com` или `lab.example.com` | `CNAME`, `www` или `lab` | `ИМЯ.github.io` |

3. После обновления DNS и выпуска сертификата включите **Enforce HTTPS** в **Settings → Pages**. Опция может появиться в течение 24 часов. [Настройка DNS](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) · [HTTPS для GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https)

Для Markdown и формул используются локальные сборки markdown-it 15.0.3 и KaTeX 0.19.1. Лицензии находятся в `assets/vendor`.
