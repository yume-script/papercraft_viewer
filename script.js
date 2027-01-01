(function () {
  'use strict';

  const BASE = 'https://www.supercoloring.com';
  const CDN = 'https://cdn.supercoloring.com/';
  const PAGE_SIZE = 100;
  const DEFAULT_QUERY = '3d papercraft';

  function listUrl(query, page) {
    return BASE + '/search/paper-craft/' + encodeURIComponent(query) + (page > 1 ? '/' + page : '');
  }

  function parseList(doc) {
    const seen = new Set();
    const items = [];
    const pattern = /\/media\/paper-craft\/(\d+)\/([^/?#]+)/;
    doc.querySelectorAll('a[href*="/media/paper-craft/"]').forEach(function (anchor) {
      const match = (anchor.getAttribute('href') || '').match(pattern);
      const img = anchor.querySelector('img');
      if (!match || !img || seen.has(match[1])) return;
      seen.add(match[1]);
      const alt = (img.getAttribute('alt') || '').replace(/\s+from\s+.*$/i, '').trim();
      const rawThumb = img.getAttribute('src') || '';
      let url;
      try { url = new URL(anchor.getAttribute('href'), BASE).href; } catch (_) { return; }
      items.push({
        id: match[1],
        url: url,
        title: alt || match[2].replace(/-/g, ' '),
        thumb: rawThumb.startsWith(CDN) ? rawThumb : ''
      });
    });
    const text = doc.body ? doc.body.textContent : '';
    const totalMatch = text.match(/([\d,]+)\s+Paper\s+Craft\s+Templates\s+of/i);
    return { items: items, total: totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : null };
  }

  function parseDetail(doc, id) {
    const html = doc.documentElement ? doc.documentElement.outerHTML : String(doc);
    const normalized = html.replace(/\\+"/g, '"').replace(/\\\//g, '/');
    const escapedId = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pdfPattern = new RegExp('https://cdn\\.supercoloring\\.com/paper_craft/' + escapedId + '/[^\\s"\'<>\\\\]+?\\.pdf', 'gi');
    const imagePattern = new RegExp('https://cdn\\.supercoloring\\.com/paper_craft/' + escapedId + '/[^\\s"\'<>\\\\]+?-original\\.png', 'i');
    const pdf = (normalized.match(pdfPattern) || [])[0] || '';
    const image = (normalized.match(imagePattern) || [])[0] || '';
    // "Author: 이름" 처럼 라벨로 시작하는 가장 안쪽 span 만 본다(본문 전체를 뒤지면 뒤 글자까지 딸려 온다).
    function labelled(label) {
      const pattern = new RegExp('^\\s*' + label + '\\s*:\\s*', 'i');
      const found = Array.from(doc.querySelectorAll('span')).filter(function (n) { return pattern.test(n.textContent); }).pop();
      if (!found) return { text: '', url: '' };
      const anchor = found.querySelector('a[href]');
      let url = '';
      if (anchor) {
        try {
          const parsed = new URL(anchor.getAttribute('href'), BASE);
          if (/^https?:$/.test(parsed.protocol)) url = parsed.href;
        } catch (_) { /* 잘못된 주소는 버린다 */ }
      }
      return { text: found.textContent.replace(pattern, '').replace(/\s+/g, ' ').trim().slice(0, 120), url: url };
    }
    const source = labelled('Source');
    return { pdf: pdf, image: image, author: labelled('Author').text || labelled('Published by').text, source: source.text, sourceUrl: source.url };
  }

  if (typeof module !== 'undefined') {
    module.exports = { parseList: parseList, parseDetail: parseDetail, listUrl: listUrl };
    return;
  }

  const root = container.querySelector('.ppc-root');
  if (!root) return;
  const search = root.querySelector('.ppc-search');
  const grid = root.querySelector('.ppc-grid');
  const status = root.querySelector('.ppc-status');
  const more = root.querySelector('.ppc-more');
  let query = DEFAULT_QUERY;
  let page = 1;
  let total = null;
  let token = 0;
  let loadingMore = false;
  let destroyed = false;
  const ids = new Set();

  function setStatus(message, retry) {
    status.textContent = '';
    status.appendChild(document.createTextNode(message));
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ppc-more';
      button.textContent = '다시 시도';
      button.addEventListener('click', retry, { once: true });
      status.appendChild(button);
    }
  }

  async function fetchDocument(url) {
    const proxy = await window.BookOasisPlugin.getProxyUrl(url);
    if (!proxy) throw new Error('설정 > 외부 도메인에 www.supercoloring.com 을 등록해 주세요.');
    const response = await fetch(proxy);
    if (!response.ok) throw new Error('원본 사이트에서 불러오지 못했습니다(' + response.status + ').');
    return new DOMParser().parseFromString(await response.text(), 'text/html');
  }

  function renderItems(items) {
    items.forEach(function (item) {
      if (ids.has(item.id)) return;
      ids.add(item.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ppc-card';
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.alt = item.title;
      img.src = item.thumb;
      const title = document.createElement('span');
      title.className = 'ppc-card-title';
      title.textContent = item.title;
      card.append(img, title);
      card.addEventListener('click', function () { openViewer(item); });
      grid.appendChild(card);
    });
  }

  async function loadList(append) {
    const requestToken = ++token;
    if (!append) {
      page = 1; total = null; ids.clear(); grid.textContent = ''; more.hidden = true;
    }
    loadingMore = true;
    setStatus('불러오는 중...');
    try {
      const doc = await fetchDocument(listUrl(query, page));
      if (destroyed || requestToken !== token) return;
      const result = parseList(doc);
      const before = ids.size;
      renderItems(result.items);
      total = result.total;
      const fresh = ids.size > before;
      more.hidden = !fresh || (total !== null && page * PAGE_SIZE >= total);
      page += 1;
      status.textContent = total === null ? ids.size + '개' : ids.size + ' / ' + total + '개';
      if (!ids.size) setStatus('결과가 없습니다.');
    } catch (error) {
      if (!destroyed && requestToken === token) setStatus(error.message || '목록을 불러오지 못했습니다.', function () { loadList(append); });
    } finally {
      if (requestToken === token) loadingMore = false;
    }
  }

  function makeViewer(item) {
    const overlay = document.createElement('section');
    overlay.className = 'ppc-viewer';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    const bar = document.createElement('div');
    bar.className = 'ppc-viewer-bar';
    const title = document.createElement('h2');
    title.className = 'ppc-viewer-title';
    title.textContent = item.title;
    const pageLabel = document.createElement('span');
    pageLabel.className = 'ppc-page-label';
    pageLabel.textContent = '불러오는 중';
    bar.append(title, pageLabel);
    function button(label, action) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.addEventListener('click', action);
      bar.appendChild(b); return b;
    }
    const body = document.createElement('div');
    body.className = 'ppc-viewer-body';
    const wrap = document.createElement('div');
    wrap.className = 'ppc-canvas-wrap';
    body.appendChild(wrap);
    const meta = document.createElement('div');
    meta.className = 'ppc-viewer-meta';
    overlay.append(bar, body, meta);
    let pdfDoc = null, renderTask = null, currentPage = 1, scale = 1, rotation = 0;
    let loadingTask = null, closed = false, pdfUrl = '', drawId = 0, fitWidth = false;
    let startX = null, drag = null;
    const oldOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    container.appendChild(overlay);

    async function draw() {
      if (!pdfDoc || closed) return;
      const id = ++drawId;
      if (renderTask) { renderTask.cancel(); renderTask = null; }
      pageLabel.textContent = currentPage + ' / ' + pdfDoc.numPages;
      prev.disabled = currentPage <= 1;
      next.disabled = currentPage >= pdfDoc.numPages;
      try {
        const pdfPage = await pdfDoc.getPage(currentPage);
        if (closed || id !== drawId) return;
        const angle = (pdfPage.rotate + rotation) % 360;
        const base = pdfPage.getViewport({ scale: 1, rotation: angle });
        const wide = Math.max(50, body.clientWidth - 24) / base.width;
        const tall = Math.max(50, body.clientHeight - 24) / base.height;
        const fit = Math.min(wide, tall);
        if (fitWidth) { scale = wide / fit; fitWidth = false; }
        const viewport = pdfPage.getViewport({ scale: fit * scale, rotation: angle });
        const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(16000000 / (viewport.width * viewport.height)));
        // 새 캔버스에 다 그린 뒤 바꿔 끼운다: 취소된 그리기와 겹치지 않고 깜박이지 않는다.
        const fresh = document.createElement('canvas');
        fresh.width = Math.max(1, Math.floor(viewport.width * ratio));
        fresh.height = Math.max(1, Math.floor(viewport.height * ratio));
        fresh.style.width = viewport.width + 'px';
        fresh.style.height = viewport.height + 'px';
        renderTask = pdfPage.render({ canvas: fresh, canvasContext: fresh.getContext('2d'), viewport: viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
        await renderTask.promise;
        if (closed || id !== drawId) return;
        renderTask = null;
        wrap.replaceChildren(fresh);
        body.style.touchAction = scale > 1 ? 'auto' : 'pan-y';
      } catch (error) {
        if (!closed && id === drawId && error.name !== 'RenderingCancelledException') pageLabel.textContent = '이 쪽을 그리지 못했습니다';
      }
    }

    function zoom(factor) {
      scale = Math.max(0.5, Math.min(6, scale * factor));
      draw();
    }

    function setPage(next) {
      if (!pdfDoc) return;
      const target = Math.max(1, Math.min(pdfDoc.numPages, next));
      if (target === currentPage) return;
      currentPage = target;
      body.scrollTo(0, 0);
      draw();
    }

    const prev = button('이전', function () { setPage(currentPage - 1); });
    const next = button('다음', function () { setPage(currentPage + 1); });
    prev.disabled = next.disabled = true;
    button('확대', function () { zoom(1.25); });
    button('축소', function () { zoom(1 / 1.25); });
    button('한눈에', function () { scale = 1; draw(); });
    button('폭 맞춤', function () { fitWidth = true; draw(); });
    button('돌리기', function () { rotation = (rotation + 90) % 360; draw(); });
    const pdfButton = button('원본 PDF', function () { if (pdfUrl) window.open(pdfUrl, '_blank', 'noopener'); });
    button('원본 페이지', function () { window.open(item.url, '_blank', 'noopener'); });
    pdfButton.disabled = true;
    const closeButton = button('닫기', close);
    closeButton.setAttribute('aria-label', '뷰어 닫기');

    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', draw);
      window.removeEventListener('popstate', close);
      if (renderTask) renderTask.cancel();
      if (loadingTask) loadingTask.destroy();
      document.body.style.overflow = oldOverflow;
      overlay.remove();
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    }
    function onKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') close();
      else if (event.key === 'ArrowLeft') setPage(currentPage - 1);
      else if (event.key === 'ArrowRight') setPage(currentPage + 1);
      else if (event.key === '+' || event.key === '=') zoom(1.25);
      else if (event.key === '-') zoom(1 / 1.25);
      else if (event.key === 'Tab') {
        const stops = Array.from(overlay.querySelectorAll('button:not(:disabled), a[href]'));
        const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
        if (document.activeElement !== edge) return;
        (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
      } else return;
      event.preventDefault();
      event.stopPropagation(); // 본체 단축키까지 같이 눌리지 않게
    }
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', draw);
    window.addEventListener('popstate', close);
    closeButton.focus();

    // 손가락은 확대했을 때 브라우저 스크롤에 맡기고, 마우스만 끌어서 옮긴다.
    body.addEventListener('pointerdown', function (event) {
      if (event.pointerType !== 'mouse') startX = scale <= 1 && event.isPrimary ? event.clientX : null;
      else if (event.button === 0 && event.target.closest('.ppc-canvas-wrap')) {
        event.preventDefault();
        drag = [event.clientX, event.clientY, body.scrollLeft, body.scrollTop];
        body.setPointerCapture(event.pointerId);
      }
    });
    body.addEventListener('pointercancel', function () { drag = null; startX = null; });
    body.addEventListener('pointermove', function (event) {
      if (drag) { body.scrollLeft = drag[2] - (event.clientX - drag[0]); body.scrollTop = drag[3] - (event.clientY - drag[1]); }
    });
    body.addEventListener('pointerup', function (event) {
      if (drag) drag = null;
      else if (startX !== null && Math.abs(event.clientX - startX) > 50) setPage(currentPage + (event.clientX < startX ? 1 : -1));
      startX = null;
    });

    async function loadDetail() {
      let detail = null;
      try {
        const doc = await fetchDocument(item.url);
        if (closed) return;
        detail = parseDetail(doc, item.id);
        meta.textContent = [detail.author && '만든이: ' + detail.author, detail.source && '출처: ' + detail.source].filter(Boolean).join(' · ');
        if (detail.sourceUrl) {
          const link = document.createElement('a'); link.href = detail.sourceUrl; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '출처 페이지';
          meta.append(' · ', link);
        }
        pdfUrl = detail.pdf;
        pdfButton.disabled = !pdfUrl;
        const pdfjs = window.pdfjsLib;
        if (!detail.pdf || !pdfjs) throw new Error('PDF를 사용할 수 없습니다.');
        const assets = pdfjs.GlobalWorkerOptions.workerSrc.split('?')[0].replace(/[^/]+$/, '');
        loadingTask = pdfjs.getDocument({
          url: detail.pdf, disableAutoFetch: true,
          cMapUrl: assets + 'cmaps/', cMapPacked: true,
          standardFontDataUrl: assets + 'standard_fonts/',
          wasmUrl: assets + 'wasm/', iccUrl: assets + 'iccs/'
        });
        loadingTask.onProgress = function (progress) {
          if (!pdfDoc && !closed && progress.total) pageLabel.textContent = '받는 중 ' + Math.min(100, Math.round(progress.loaded / progress.total * 100)) + '%';
        };
        pdfDoc = await loadingTask.promise;
        if (!closed) draw();
      } catch (error) {
        if (closed) return;
        console.warn('[papercraft_viewer]', error);
        body.textContent = '';
        const note = document.createElement('p');
        note.textContent = detail ? '도안 PDF를 열지 못해 미리보기 그림을 보여 줍니다.' : error.message;
        body.appendChild(note);
        const picture = (detail && detail.image) || item.thumb;
        if (picture) {
          const img = document.createElement('img'); img.className = 'ppc-fallback'; img.src = picture; img.alt = item.title; img.referrerPolicy = 'no-referrer'; body.appendChild(img);
        }
        const link = document.createElement('a'); link.href = item.url; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '원본 페이지에서 보기';
        body.appendChild(link);
        pageLabel.textContent = '미리보기';
      }
    }
    loadDetail();
    return close;
  }

  let activeClose = null;
  function openViewer(item) {
    if (activeClose) activeClose();
    activeClose = makeViewer(item);
  }
  // 본체는 다른 플러그인으로 옮길 때 container 는 두고 안쪽만 갈아 끼운다.
  const removalObserver = new MutationObserver(function () {
    if (root.isConnected) return;
    destroyed = true;
    if (activeClose) activeClose();
    removalObserver.disconnect();
  });
  removalObserver.observe(container, { childList: true });

  function markChip() {
    root.querySelectorAll('.ppc-chip').forEach(function (chip) {
      const on = chip.dataset.query === query;
      chip.classList.toggle('ppc-chip-active', on);
      chip.setAttribute('aria-pressed', String(on));
    });
  }

  root.querySelectorAll('.ppc-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      search.value = '';
      query = chip.dataset.query;
      markChip();
      loadList(false);
    });
  });
  // 글자마다 찾지 않고 제출할 때만 원본 사이트에 묻는다.
  root.querySelector('.ppc-form').addEventListener('submit', function (event) {
    event.preventDefault();
    query = search.value.trim() || DEFAULT_QUERY;
    markChip();
    loadList(false);
  });
  more.addEventListener('click', function () {
    if (loadingMore || more.hidden) return;
    loadList(true);
  });
  markChip();
  loadList(false);
}());
