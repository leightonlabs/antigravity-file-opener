import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

const TogglePaneResultSchema = z.object({
  isError: z.boolean().optional(),
}).passthrough();

const ICONS = {
  chevron: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.25 6.25 3.75 3.75 3.75-3.75"/></svg>',
  open: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 3.5H4a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 4 13.5h7a1.5 1.5 0 0 0 1.5-1.5V9.5"/><path d="M9.5 2.5h4v4"/><path d="M13.5 2.5 7.75 8.25"/></svg>',
  folder: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.25 5.25V12a1.5 1.5 0 0 0 1.5 1.5h8.5a1.5 1.5 0 0 0 1.5-1.5V6.5a1.5 1.5 0 0 0-1.5-1.5H7.8L6.4 3.4a1 1 0 0 0-.75-.35H3.75a1.5 1.5 0 0 0-1.5 1.5Z"/></svg>',
  sidebar: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2"/><path d="M9.75 2.75v10.5"/><path d="M4.75 6h2.75M4.75 8.5h2.75"/></svg>',
  copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="4.5" width="8.25" height="9.25" rx="1.5"/><path d="M3.25 10.75a1.25 1.25 0 0 1-.75-1.15V3.75A1.5 1.5 0 0 1 4 2.25h5.6c.45 0 .85.22 1.1.55"/></svg>',
};

const PREVIEW_LIMIT = 3;

let hostPlatform = 'win32';

function platformLabels() {
  if (hostPlatform === 'darwin') {
    return {
      modKey: 'Cmd',
      revealTitle: '在访达 (Finder) 中显示',
      revealOk: '已在访达中定位',
    };
  }
  if (hostPlatform === 'linux') {
    return {
      modKey: 'Ctrl',
      revealTitle: '在文件管理器中显示',
      revealOk: '已打开所在目录',
    };
  }
  return {
    modKey: 'Ctrl',
    revealTitle: '在资源管理器中显示',
    revealOk: '已定位目录',
  };
}

const root = document.getElementById('root');
const app = new App({ name: 'file-opener', version: '1.0.0' }, {});

function syncTheme(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

function updateCtrlState(pressed) {
  document.body.classList.toggle('ctrl-held', Boolean(pressed));
}

window.addEventListener('keydown', event => {
  if (event.key === 'Control' || event.key === 'Meta') updateCtrlState(true);
});
window.addEventListener('keyup', event => {
  if (event.key === 'Control' || event.key === 'Meta') updateCtrlState(false);
});
window.addEventListener('blur', () => updateCtrlState(false));

function setRowStatus(rowEl, text, kind = 'ok') {
  const statusEl = rowEl.querySelector('.status');
  if (!statusEl) return;
  clearTimeout(Number(statusEl.dataset.timer || 0));
  statusEl.textContent = text;
  statusEl.title = text;
  statusEl.className = `status is-visible ${kind === 'err' ? 'is-err' : 'is-ok'}`;
  const timer = window.setTimeout(() => {
    statusEl.className = 'status';
    statusEl.textContent = '';
    statusEl.title = '';
  }, kind === 'err' ? 4000 : 2200);
  statusEl.dataset.timer = String(timer);
}

async function runOpenDefault(item, rowEl) {
  if (!item.exists || !item.path) {
    setRowStatus(rowEl, item.error || '文件不存在', 'err');
    return;
  }
  try {
    setRowStatus(rowEl, '正在打开…', 'ok');
    const res = await app.callServerTool({
      name: 'open_in_default_app',
      arguments: { path: item.path },
    });
    if (res?.isError) {
      const msg = res.structuredContent?.error || res.content?.[0]?.text || '打开失败';
      setRowStatus(rowEl, msg, 'err');
    } else {
      setRowStatus(rowEl, res?.structuredContent?.message || '已调用默认应用', 'ok');
    }
  } catch (err) {
    setRowStatus(rowEl, err?.message || '打开失败', 'err');
  }
}

async function runReveal(item, rowEl) {
  if (!item.exists || !item.path) {
    setRowStatus(rowEl, item.error || '文件不存在', 'err');
    return;
  }
  try {
    const res = await app.callServerTool({
      name: 'reveal_in_explorer',
      arguments: { path: item.path },
    });
    if (res?.isError) {
      setRowStatus(rowEl, res.structuredContent?.error || '定位失败', 'err');
    } else {
      setRowStatus(rowEl, platformLabels().revealOk, 'ok');
    }
  } catch (err) {
    setRowStatus(rowEl, err?.message || '定位失败', 'err');
  }
}

async function runSidebarPreview(item, rowEl) {
  if (!item.exists || !item.fileUri) {
    setRowStatus(rowEl, '无法在侧栏预览', 'err');
    return;
  }
  try {
    const res = await app.request(
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: { tabType: 'fileView', uri: item.fileUri },
      },
      TogglePaneResultSchema
    );
    if (res?.isError) {
      setRowStatus(rowEl, '侧栏暂不支持此路径', 'err');
    } else {
      setRowStatus(rowEl, '已在侧栏打开', 'ok');
    }
  } catch {
    setRowStatus(rowEl, '当前界面不支持侧栏预览', 'err');
  }
}

async function runCopyPath(item, rowEl) {
  const target = item.path || item.input;
  if (!target) return;
  try {
    const res = await app.callServerTool({
      name: 'copy_file_path',
      arguments: { path: target },
    });
    if (!res?.isError) {
      setRowStatus(rowEl, '已复制路径', 'ok');
      return;
    }
  } catch {}

  try {
    await navigator.clipboard.writeText(target);
    setRowStatus(rowEl, '已复制路径', 'ok');
  } catch {
    setRowStatus(rowEl, '复制失败', 'err');
  }
}

function createRow(item) {
  const labels = platformLabels();
  const row = document.createElement('div');
  row.className = `row${item.exists ? ' is-clickable' : ''}`;

  const main = document.createElement('div');
  main.className = `main${item.exists ? '' : ' is-disabled'}`;
  main.tabIndex = item.exists ? 0 : -1;
  main.setAttribute('role', 'button');
  main.title = item.exists
    ? `${item.path}\n${labels.modKey}+左键 或 单击：用本地默认应用打开`
    : `${item.path || item.input}\n${item.error || '文件不存在'}`;

  const badge = document.createElement('span');
  badge.className = `badge${!item.exists ? ' is-missing' : item.isDirectory ? ' is-dir' : ''}`;
  badge.textContent = !item.exists ? '缺失' : (item.ext || 'FILE');

  const meta = document.createElement('div');
  meta.className = 'meta';

  const titleLine = document.createElement('div');
  titleLine.className = 'title-line';

  const filename = document.createElement('span');
  filename.className = 'filename';
  filename.textContent = item.name || item.path || item.input;
  titleLine.appendChild(filename);

  if (item.note) {
    const note = document.createElement('span');
    note.className = 'note';
    note.textContent = item.note;
    titleLine.appendChild(note);
  }

  const subline = document.createElement('div');
  subline.className = 'subline';

  const filepath = document.createElement('span');
  filepath.className = 'filepath';
  filepath.textContent = item.exists ? (item.dir || item.path) : (item.error || item.path || item.input);
  subline.appendChild(filepath);

  if (item.exists && item.sizeText) {
    const size = document.createElement('span');
    size.className = 'size';
    size.textContent = `· ${item.sizeText}`;
    subline.appendChild(size);
  }

  const ctrlPill = document.createElement('span');
  ctrlPill.className = 'ctrl-pill';
  ctrlPill.textContent = `${labels.modKey}+点击 默认应用打开`;
  subline.appendChild(ctrlPill);

  meta.append(titleLine, subline);
  main.append(badge, meta);

  main.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    runOpenDefault(item, row);
  });
  main.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      runOpenDefault(item, row);
    }
  });

  const status = document.createElement('span');
  status.className = 'status';
  status.setAttribute('role', 'status');

  const actions = document.createElement('div');
  actions.className = 'actions';

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'btn btn-primary';
  openBtn.disabled = !item.exists;
  openBtn.title = `用本地默认应用打开（也支持 ${labels.modKey}+左键点击整行）`;
  openBtn.innerHTML = `${ICONS.open}<span class="btn-text">默认打开</span>`;
  openBtn.addEventListener('click', event => {
    event.stopPropagation();
    runOpenDefault(item, row);
  });

  const revealBtn = document.createElement('button');
  revealBtn.type = 'button';
  revealBtn.className = 'btn btn-icon';
  revealBtn.disabled = !item.exists;
  revealBtn.title = labels.revealTitle;
  revealBtn.setAttribute('aria-label', labels.revealTitle);
  revealBtn.innerHTML = ICONS.folder;
  revealBtn.addEventListener('click', event => {
    event.stopPropagation();
    runReveal(item, row);
  });

  const sidebarBtn = document.createElement('button');
  sidebarBtn.type = 'button';
  sidebarBtn.className = 'btn btn-icon';
  sidebarBtn.disabled = !item.exists || item.isDirectory;
  sidebarBtn.title = '在 Antigravity 侧栏中预览';
  sidebarBtn.setAttribute('aria-label', '在 Antigravity 侧栏中预览');
  sidebarBtn.innerHTML = ICONS.sidebar;
  sidebarBtn.addEventListener('click', event => {
    event.stopPropagation();
    runSidebarPreview(item, row);
  });

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn btn-icon';
  copyBtn.title = '复制本地完整路径';
  copyBtn.setAttribute('aria-label', '复制本地完整路径');
  copyBtn.innerHTML = ICONS.copy;
  copyBtn.addEventListener('click', event => {
    event.stopPropagation();
    runCopyPath(item, row);
  });

  actions.append(openBtn, revealBtn, sidebarBtn, copyBtn);

  // Ctrl+Click anywhere on the row (even blank padding) triggers default app open
  row.addEventListener('click', event => {
    if ((event.ctrlKey || event.metaKey) && !event.target.closest('button')) {
      event.preventDefault();
      runOpenDefault(item, row);
    }
  });

  row.append(main, status, actions);
  return row;
}

function buildPreviewText(items) {
  const names = items
    .map(item => item.name || item.path || item.input)
    .filter(Boolean);
  if (!names.length) return '';
  if (names.length <= 3) return names.join('、');
  return `${names.slice(0, 3).join('、')} 等`;
}

function renderItems(items) {
  root.innerHTML = '';
  const card = document.createElement('div');
  card.className = 'card';
  if (!Array.isArray(items) || items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'loading';
    empty.textContent = '未提供文件路径';
    card.appendChild(empty);
  } else {
    const hasMore = items.length > PREVIEW_LIMIT;
    const extraCount = hasMore ? items.length - PREVIEW_LIMIT : 0;
    let panelCollapsed = false;
    let showAll = !hasMore;

    const header = document.createElement('button');
    header.type = 'button';
    header.className = 'card-header';
    header.setAttribute('aria-controls', 'file-opener-list');

    const headerLeft = document.createElement('span');
    headerLeft.className = 'card-header-left';

    const chevron = document.createElement('span');
    chevron.className = 'card-chevron';
    chevron.innerHTML = ICONS.chevron;

    const title = document.createElement('span');
    title.className = 'card-header-title';
    title.textContent = `本回复相关文件 · ${items.length} 项`;

    const preview = document.createElement('span');
    preview.className = 'card-header-preview';
    preview.textContent = buildPreviewText(items);

    headerLeft.append(chevron, title, preview);

    const headerRight = document.createElement('span');
    headerRight.className = 'card-header-right';

    const hint = document.createElement('span');
    hint.className = 'card-header-hint';
    hint.textContent = `单击 / ${platformLabels().modKey}+左键 默认应用打开`;

    const toggleTag = document.createElement('span');
    toggleTag.className = 'card-toggle-tag';

    headerRight.append(hint, toggleTag);
    header.append(headerLeft, headerRight);

    const body = document.createElement('div');
    body.id = 'file-opener-list';
    body.className = 'card-body';

    const initialItems = hasMore ? items.slice(0, PREVIEW_LIMIT) : items;
    for (const item of initialItems) {
      body.appendChild(createRow(item));
    }

    let extraWrap = null;
    let moreBtn = null;
    let moreLabel = null;

    if (hasMore) {
      extraWrap = document.createElement('div');
      extraWrap.id = 'file-opener-extra';
      extraWrap.className = 'extra-rows';
      for (const item of items.slice(PREVIEW_LIMIT)) {
        extraWrap.appendChild(createRow(item));
      }

      moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'card-more';
      moreBtn.setAttribute('aria-controls', 'file-opener-extra');
      moreBtn.innerHTML = ICONS.chevron;

      moreLabel = document.createElement('span');
      moreBtn.appendChild(moreLabel);

      body.append(extraWrap, moreBtn);
    }

    const syncState = () => {
      card.classList.toggle('is-collapsed', panelCollapsed);
      body.hidden = panelCollapsed;
      header.setAttribute('aria-expanded', String(!panelCollapsed));
      header.title = panelCollapsed ? '点击展开文件列表' : '点击折叠整个面板';
      toggleTag.textContent = panelCollapsed ? '展开' : '收起';

      if (extraWrap && moreBtn && moreLabel) {
        extraWrap.hidden = !showAll;
        moreBtn.classList.toggle('is-expanded', showAll);
        moreBtn.setAttribute('aria-expanded', String(showAll));
        moreLabel.textContent = showAll
          ? `收起至前 ${PREVIEW_LIMIT} 项`
          : `展开其余 ${extraCount} 项`;
      }
    };

    header.addEventListener('click', () => {
      panelCollapsed = !panelCollapsed;
      syncState();
    });

    if (moreBtn) {
      moreBtn.addEventListener('click', () => {
        showAll = !showAll;
        syncState();
      });
    }

    syncState();
    card.append(header, body);
  }
  root.appendChild(card);
}

function renderLoadingFromArgs(args) {
  if (!args) return;
  const list = [];
  if (args.path) list.push({ path: args.path, name: args.label || args.path, note: args.note || '', exists: true });
  if (Array.isArray(args.files)) {
    for (const f of args.files) {
      if (f?.path) list.push({ path: f.path, name: f.label || f.path, note: f.note || '', exists: true });
    }
  }
  if (list.length) {
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'card';
    const msg = document.createElement('div');
    msg.className = 'loading';
    msg.textContent = `正在加载：${list.map(i => i.name).join('、')}…`;
    card.appendChild(msg);
    root.appendChild(card);
  }
}

app.ontoolinput = ({ arguments: args }) => {
  renderLoadingFromArgs(args);
};

app.ontoolresult = result => {
  if (typeof result?.structuredContent?.platform === 'string') {
    hostPlatform = result.structuredContent.platform;
  }
  const items = result?.structuredContent?.items;
  if (Array.isArray(items)) {
    renderItems(items);
  } else if (result?.isError) {
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'card';
    const errEl = document.createElement('div');
    errEl.className = 'loading';
    errEl.textContent = result.content?.[0]?.text || '加载失败';
    card.appendChild(errEl);
    root.appendChild(card);
  }
};

app.onhostcontextchanged = ctx => {
  syncTheme(ctx);
};

(async () => {
  try {
    await app.connect();
    syncTheme(app.getHostContext());
  } catch (err) {
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'card';
    const msg = document.createElement('div');
    msg.className = 'loading';
    msg.textContent = `连接宿主失败：${err?.message || '未知错误'}`;
    card.appendChild(msg);
    root.appendChild(card);
  }
})();
