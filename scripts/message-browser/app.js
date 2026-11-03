const form = document.querySelector('#filters');
const list = document.querySelector('#messages');
const status = document.querySelector('#status');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
let page = 1,
  controller;
const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
function restore() {
  const params = new URLSearchParams(location.search);
  for (const name of ['q', 'chat', 'kind', 'from', 'to', 'order'])
    form.elements[name].value =
      params.get(name) || (name === 'order' ? 'desc' : '');
  page = Math.max(1, Number(params.get('page')) || 1);
}
async function load(push = true) {
  controller?.abort();
  controller = new AbortController();
  const params = new URLSearchParams(new FormData(form));
  params.set('page', page);
  for (const [key, value] of [...params]) if (!value) params.delete(key);
  if (push) history.pushState(null, '', `?${params}`);
  previous.disabled = next.disabled = true;
  status.textContent = 'Loading messages…';
  list.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(`/api/messages?${params}`, {
      signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
    if (page > pages) {
      page = pages;
      return load();
    }
    list.replaceChildren();
    for (const message of data.rows) {
      const article = element(
        'article',
        '',
        message.is_bot_message ? 'message bot' : 'message',
      );
      const meta = element('div', '', 'meta');
      meta.append(
        element(
          'strong',
          message.sender_name || message.sender || 'Unknown sender',
        ),
      );
      if (message.is_bot_message) meta.append(element('span', 'Bot', 'badge'));
      else if (message.is_from_me) meta.append(element('span', 'Me', 'badge'));
      meta.append(element('span', message.chat_name, 'chat-name'));
      const date = new Date(message.timestamp);
      const time = element(
        'time',
        Number.isNaN(date.getTime())
          ? message.timestamp
          : dateFormat.format(date),
      );
      time.title = message.timestamp;
      meta.append(time);
      const content = element(
        'div',
        message.content || '(empty message)',
        'content',
      );
      const details = element('details', '');
      details.append(
        element('summary', 'Details'),
        element(
          'pre',
          `Message: ${message.id}\nChat: ${message.chat_jid}\nSender: ${message.sender}\nTimestamp: ${message.timestamp}`,
        ),
      );
      article.append(meta, content, details);
      list.append(article);
    }
    if (!data.rows.length)
      list.append(element('p', 'No messages match these filters.', 'empty'));
    status.textContent = `${data.total.toLocaleString()} messages${data.total ? ` · ${(page - 1) * data.pageSize + 1}–${Math.min(page * data.pageSize, data.total)}` : ''}`;
    document.querySelector('#page').textContent = `${page} / ${pages}`;
    previous.disabled = page <= 1;
    next.disabled = page >= pages;
    list.removeAttribute('aria-busy');
  } catch (error) {
    if (error.name === 'AbortError') return;
    list.replaceChildren();
    list.removeAttribute('aria-busy');
    status.textContent = `Unable to load messages: ${error.message}. Try Refresh.`;
  }
}
form.addEventListener('submit', (event) => {
  event.preventDefault();
  page = 1;
  load();
});
form.addEventListener('change', (event) => {
  if (event.target.name !== 'q') {
    page = 1;
    load();
  }
});
document.querySelector('#clear-filters').onclick = () => {
  form.reset();
  page = 1;
  load();
};
document.querySelector('#refresh').onclick = () => load(false);
previous.onclick = () => {
  page--;
  load();
  window.scrollTo(0, 0);
};
next.onclick = () => {
  page++;
  load();
  window.scrollTo(0, 0);
};
window.addEventListener('popstate', () => {
  restore();
  load(false);
});
async function init() {
  try {
    const response = await fetch('/api/chats');
    if (!response.ok) throw new Error('Could not load chats');
    for (const chat of await response.json()) {
      const option = element(
        'option',
        `${chat.name || chat.jid} (${chat.count})`,
      );
      option.value = chat.jid;
      form.elements.chat.append(option);
    }
    restore();
    await load(false);
  } catch (error) {
    status.textContent = error.message;
  }
}
init();
