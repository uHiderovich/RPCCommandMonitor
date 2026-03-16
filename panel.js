// Хранилище всех запросов
let allRequests = [];
let expandedRows = new Set();

// Получаем элементы DOM
const tableBody = document.getElementById('table-body');
const filterInput = document.getElementById('filterInput');
const statsSpan = document.getElementById('stats');

// Функция для извлечения команды из заголовка
function extractRpcCommand(headerValue) {
    if (!headerValue) return '';
    const parts = headerValue.split('\\');
    return parts[parts.length - 1] || '';
}

// Парсинг JSON (безопасный)
function safeJsonParse(str) {
    if (!str) return null;
    try {
        return JSON.parse(str);
    } catch {
        return null;
    }
}

// Рендер примитивного JSON-значения
function renderJsonPrimitive(value) {
    if (value === null) return '<span class="json-null">null</span>';
    if (typeof value === 'boolean') return '<span class="json-boolean">' + value + '</span>';
    if (typeof value === 'number') return '<span class="json-number">' + value + '</span>';
    if (typeof value === 'string') return '<span class="json-string">' + escapeHtml(JSON.stringify(value)) + '</span>';
    return '';
}

// Превью для свёрнутого значения
function collapsiblePreview(value) {
    if (Array.isArray(value)) return value.length === 0 ? '[]' : '[' + value.length + ' items]';
    return Object.keys(value).length === 0 ? '{}' : '{ ' + Object.keys(value).length + ' keys }';
}

// Рендер записей объекта/массива (без обёртки)
function renderJsonEntries(value, depth) {
    if (Array.isArray(value)) {
        const len = value.length;
        return value.map((item, i) => {
            const keyHtml = '<span class="json-index">' + i + ': </span>';
            const comma = i < len - 1 ? '<span class="json-comma">,</span>' : '';
            return renderJsonEntry(keyHtml, item, depth, comma);
        }).join('');
    }
    const entries = Object.entries(value);
    const len = entries.length;
    return entries.map(([k, v], i) => {
        const keyHtml = '<span class="json-key">' + escapeHtml(JSON.stringify(k)) + ': </span>';
        const comma = i < len - 1 ? '<span class="json-comma">,</span>' : '';
        return renderJsonEntry(keyHtml, v, depth, comma);
    }).join('');
}

// Рендер одной записи (ключ + значение)
function renderJsonEntry(keyHtml, value, depth, comma) {
    const indent = (depth * 16) + 'px';
    const isObj = typeof value === 'object' && value !== null;
    if (!isObj) {
        return '<div class="json-entry" style="padding-left:' + indent + '">' + keyHtml + renderJsonPrimitive(value) + comma + '</div>';
    }
    const open = Array.isArray(value) ? '[' : '{';
    const close = Array.isArray(value) ? ']' : '}';
    const preview = collapsiblePreview(value);
    return '<div class="json-entry json-node json-collapsed">' +
        '<div class="json-line" style="padding-left:' + indent + '">' +
            '<span class="json-toggle">▶</span>' +
            keyHtml +
            '<span class="json-preview">' + escapeHtml(preview) + comma + '</span>' +
            '<span class="json-bracket-open">' + open + '</span>' +
        '</div>' +
        '<div class="json-children">' + renderJsonEntries(value, depth + 1) + '</div>' +
        '<span class="json-bracket-close" style="padding-left:' + indent + '">' + close + comma + '</span>' +
        '</div>';
}

// Точка входа рендера
function renderCollapsibleJson(value) {
    if (value === null || typeof value !== 'object') {
        return '<div class="json-tree">' + renderJsonPrimitive(value) + '</div>';
    }
    const open = Array.isArray(value) ? '[' : '{';
    const close = Array.isArray(value) ? ']' : '}';
    return '<div class="json-tree"><div class="json-root">' +
        '<div class="json-bracket-root">' + open + '</div>' +
        renderJsonEntries(value, 1) +
        '<div class="json-bracket-root">' + close + '</div>' +
        '</div></div>';
}

// Форматирование данных для отображения
function formatData(data) {
    if (data === undefined || data === null) return '<span class="empty-value">— нет данных —</span>';

    if (typeof data === 'object') {
        return renderCollapsibleJson(data);
    }

    if (typeof data === 'string') {
        const parsed = safeJsonParse(data);
        if (parsed !== null) {
            return renderCollapsibleJson(parsed);
        }
        return escapeHtml(data);
    }

    return renderJsonPrimitive(data);
}

// Экранирование HTML
function escapeHtml(unsafe) {
    return unsafe
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Получение тела запроса
function getRequestBody(request) {
    if (!request.request || !request.request.postData) {
        return null;
    }
    return request.request.postData.text || null;
}

// Получение тела ответа (из кэша или синхронно, если доступно)
function getResponseBody(req) {
    if (req.responseBody !== undefined && req.responseBody !== null) {
        return req.responseBody;
    }
    const request = req.request;
    if (!request.response || !request.response.content) {
        return null;
    }
    if (request.response.content.encoding === 'base64' && request.response.content.text) {
        try {
            return atob(request.response.content.text);
        } catch {
            return request.response.content.text;
        }
    }
    return request.response.content.text || null;
}

// Форматирование заголовков
function formatHeaders(headers) {
    if (!headers || headers.length === 0) {
        return '<span class="empty-value">— нет заголовков —</span>';
    }

    const importantHeaders = [];
    const otherHeaders = [];

    headers.forEach(header => {
        const name = header.name.toLowerCase();
        if (name.includes('rpc') || name.includes('content') || name.includes('auth')) {
            importantHeaders.push(header);
        } else {
            otherHeaders.push(header);
        }
    });

    let html = '<div class="headers-block"><div class="headers-inner">';
    const renderHeader = (h) =>
        `<div class="header-row"><span class="header-name">${escapeHtml(h.name)}</span><span class="header-value">${escapeHtml(h.value)}</span></div>`;

    importantHeaders.forEach(header => { html += renderHeader(header); });
    if (otherHeaders.length > 0) {
        html += `<details class="headers-details"><summary>Ещё ${otherHeaders.length} заголовков</summary><div class="headers-other">`;
        otherHeaders.forEach(header => { html += renderHeader(header); });
        html += '</div></details>';
    }
    html += '</div></div>';
    return html;
}

// Поиск внутри JSON-блока
function initBlockSearch(wrapper) {
    const input = wrapper.querySelector('.block-search-input');
    const counter = wrapper.querySelector('.block-search-counter');
    const clearBtnEl = wrapper.querySelector('.block-search-clear');
    const block = wrapper.querySelector('.payload-block, .response-block');
    if (!input || !block) return;

    let matches = [];
    let currentIndex = -1;
    let lastQuery = '';

    function resetSearch() {
        block.querySelectorAll('.json-search-match').forEach(el => el.classList.remove('json-search-match'));
        block.querySelectorAll('.json-search-active').forEach(el => el.classList.remove('json-search-active'));
        matches = [];
        currentIndex = -1;
        lastQuery = '';
        counter.textContent = '';
        input.value = '';
    }

    function expandToEntry(entry) {
        let parent = entry.parentElement;
        while (parent && parent !== block) {
            if (parent.classList.contains('json-node') && parent.classList.contains('json-collapsed')) {
                parent.classList.remove('json-collapsed');
                const toggle = parent.querySelector(':scope > .json-line > .json-toggle');
                if (toggle) toggle.textContent = '▼';
            }
            parent = parent.parentElement;
        }
    }

    function getEntrySearchText(entry) {
        let text = '';
        const selectors = [
            ':scope > .json-key', ':scope > .json-line > .json-key',
            ':scope > .json-index', ':scope > .json-line > .json-index',
            ':scope > .json-string', ':scope > .json-number',
            ':scope > .json-boolean', ':scope > .json-null'
        ];
        selectors.forEach(sel => {
            const el = entry.querySelector(sel);
            if (el) text += el.textContent + ' ';
        });
        return text;
    }

    function findMatches(query) {
        const q = query.toLowerCase();
        return Array.from(block.querySelectorAll('.json-entry')).filter(entry =>
            getEntrySearchText(entry).toLowerCase().includes(q)
        );
    }

    function navigateTo(index) {
        if (matches[currentIndex]) {
            matches[currentIndex].classList.remove('json-search-active');
        }
        currentIndex = index;
        const entry = matches[currentIndex];
        expandToEntry(entry);
        entry.classList.add('json-search-active');
        entry.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        counter.textContent = (currentIndex + 1) + '/' + matches.length;
    }

    input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        const query = input.value.trim();
        if (!query) {
            resetSearch();
            return;
        }
        if (query !== lastQuery) {
            block.querySelectorAll('.json-search-match').forEach(el => el.classList.remove('json-search-match'));
            block.querySelectorAll('.json-search-active').forEach(el => el.classList.remove('json-search-active'));
            lastQuery = query;
            matches = findMatches(query);
            currentIndex = -1;
            matches.forEach(m => m.classList.add('json-search-match'));
            if (matches.length > 0) {
                navigateTo(0);
            } else {
                counter.textContent = '0/0';
            }
        } else if (matches.length > 0) {
            navigateTo((currentIndex + 1) % matches.length);
        }
    });

    input.addEventListener('click', (e) => e.stopPropagation());
    clearBtnEl.addEventListener('click', (e) => {
        e.stopPropagation();
        resetSearch();
    });
}

// Создание строки таблицы
function createRow(req) {
    const request = req.request;
    const command = req.command;
    const row = document.createElement('tr');
    row.dataset.command = command;
    row.dataset.url = request.request.url;

    // Статус запроса
    const status = request.response ? request.response.status : 'pending';

    // Команда
    const commandCell = document.createElement('td');
    commandCell.innerHTML = `
        <div>
            <span class="method-badge method-${request.request.method}">${request.request.method}</span>
            <span class="command-name">${escapeHtml(command)}</span>
            ${status ? `<span class="status-badge status-${Math.floor(status/100)}xx">${status}</span>` : ''}
        </div>
    `;

    // Заголовки
    const headersCell = document.createElement('td');
    headersCell.innerHTML = formatHeaders(request.request.headers);

    // Полезная нагрузка (тело запроса)
    const payloadCell = document.createElement('td');
    const requestBody = getRequestBody(request);
    if (requestBody) {
        payloadCell.innerHTML = '<div class="json-block-wrapper">' +
            '<div class="block-search"><input type="text" class="block-search-input" placeholder="Поиск..."><span class="block-search-counter"></span><span class="block-search-clear">&times;</span></div>' +
            '<div class="payload-block">' + formatData(requestBody) + '</div></div>';
        initBlockSearch(payloadCell);
    } else {
        payloadCell.innerHTML = '<span class="empty-value">— нет тела —</span>';
    }

    // Ответ
    const responseCell = document.createElement('td');
    const responseBody = getResponseBody(req);
    if (responseBody) {
        responseCell.innerHTML = '<div class="json-block-wrapper">' +
            '<div class="block-search"><input type="text" class="block-search-input" placeholder="Поиск..."><span class="block-search-counter"></span><span class="block-search-clear">&times;</span></div>' +
            '<div class="response-block">' + formatData(responseBody) + '</div></div>';
        initBlockSearch(responseCell);
    } else {
        responseCell.innerHTML = '<span class="empty-value">— нет ответа —</span>';
    }

    row.appendChild(commandCell);
    row.appendChild(headersCell);
    row.appendChild(payloadCell);
    row.appendChild(responseCell);

    row.addEventListener('click', (e) => {
        if (e.target.closest('.json-line, .block-search')) return;
        document.querySelectorAll('tr.selected').forEach(r => r.classList.remove('selected'));
        row.classList.add('selected');
    });

    return row;
}

// Делегирование клика по сворачиванию JSON
tableBody.addEventListener('click', (e) => {
    const line = e.target.closest('.json-line');
    if (line) {
        const node = line.closest('.json-node');
        if (node) {
            e.stopPropagation();
            const collapsed = node.classList.toggle('json-collapsed');
            const t = node.querySelector('.json-toggle');
            if (t) t.textContent = collapsed ? '▶' : '▼';
        }
    }
});

// Обновление статистики и фильтрация
function updateDisplay() {
    const filterText = filterInput.value.toLowerCase();

    // Фильтруем
    const filteredRequests = allRequests.filter(req =>
        req.command.toLowerCase().includes(filterText) ||
        req.url.toLowerCase().includes(filterText)
    );

    // Перестраиваем таблицу
    tableBody.innerHTML = '';
    filteredRequests.forEach(req => {
        const row = createRow(req);
        tableBody.appendChild(row);
    });

    // Обновляем статистику
    statsSpan.textContent = `Записей: ${filteredRequests.length} (всего: ${allRequests.length})`;
}

// Слушаем запросы
chrome.devtools.network.onRequestFinished.addListener((request) => {
    // Ищем заголовок x-rpc-command
    const rpcHeader = request.request.headers.find(
        header => header.name.toLowerCase() === 'x-rpc-command'
    );

    if (rpcHeader && rpcHeader.value) {
        const command = extractRpcCommand(rpcHeader.value);

        const entry = {
            request: request,
            command: command,
            url: request.request.url,
            timestamp: request.startedDateTime,
            responseBody: null
        };
        allRequests.unshift(entry);

        if (allRequests.length > 200) {
            allRequests.pop();
        }

        updateDisplay();

        request.getContent((content, encoding) => {
            if (content) {
                entry.responseBody = encoding === 'base64' ? atob(content) : content;
                updateDisplay();
            }
        });
    }
});

// Очистка при перезагрузке инспектируемой страницы
chrome.devtools.network.onNavigated.addListener(() => {
    allRequests = [];
    updateDisplay();
});

filterInput.addEventListener('input', updateDisplay);

// Стили для JSON (добавляем в head)
const style = document.createElement('style');
style.textContent = `
    .json-key { color: #922; font-weight: bold; }
    .json-string { color: #292; }
    .json-number { color: #22a; }
    .json-boolean { color: #a22; }
    .json-null { color: #a2a; }
`;
document.head.appendChild(style);

// Добавляем горячие клавиши
document.addEventListener('keydown', (e) => {
    // Ctrl+F - фокус на фильтр
    if (e.ctrlKey && e.key === 'f') {
        e.preventDefault();
        filterInput.focus();
    }
});

console.log('RPC Panel initialized');