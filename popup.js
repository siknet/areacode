let areaData = {};

const inputEl = document.getElementById('searchInput');
const historyCheck = document.getElementById('historyCheck');
const recentArea = document.getElementById('recentArea');
const resultArea = document.getElementById('resultArea');

const RECENT_KEY = 'recentQueries';
const RECENT_LIMIT = 5;
const params = new URLSearchParams(location.search);
const isStandalone = params.get('standalone') === '1';

// Chrome action popup失焦会自动关闭。这里在非独立模式下拉起独立窗口来实现常驻查询。
if (!isStandalone) {
  const url = chrome.runtime.getURL('popup.html?standalone=1');
  window.open(url, 'area-query-window', 'width=460,height=640,resizable=yes,scrollbars=yes');
  window.close();
}

fetch('merged_area_data.json')
  .then(response => response.json())
  .then(data => {
    areaData = data;
    renderRecentQueries();
  });

inputEl.addEventListener('input', () => {
  const val = inputEl.value.trim();
  if (val.length < 2) {
    resultArea.innerHTML = '';
    renderRecentQueries();
    return;
  }
  saveRecentQuery(val);
  render(val);
});

historyCheck.addEventListener('change', () => {
  if (!inputEl.value.trim()) {
    renderRecentQueries();
    return;
  }
  render(inputEl.value.trim());
});

function getRecentQueries() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveRecentQuery(query) {
  const list = getRecentQueries().filter(item => item !== query);
  list.unshift(query);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_LIMIT)));
  renderRecentQueries();
}

function renderRecentQueries() {
  const items = getRecentQueries();
  if (!historyCheck.checked || items.length === 0) {
    recentArea.style.display = 'none';
    recentArea.innerHTML = '';
    return;
  }

  recentArea.style.display = 'block';
  recentArea.innerHTML = `
    <div><b>最近查询</b></div>
    ${items.map(item => `<div class="history-item recent-item" data-query="${escapeHtml(item)}">${escapeHtml(item)}</div>`).join('')}
  `;

  recentArea.querySelectorAll('.recent-item').forEach(el => {
    el.addEventListener('click', () => {
      const q = el.getAttribute('data-query') || '';
      inputEl.value = q;
      render(q);
    });
  });
}

function render(query) {
  resultArea.innerHTML = '';

  if (/^\d+x?$/i.test(query)) {
    processNumericQuery(query);
  } else {
    processTextQuery(query);
  }
}

function getCheckDigit(id17) {
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checkDigits = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += parseInt(id17[i], 10) * weights[i];
  }
  return checkDigits[sum % 11];
}

function processNumericQuery(query) {
  let html = '';

  if (query.length === 15 || query.length === 18) {
    let id18 = query;
    let isConverted = false;

    if (query.length === 15) {
      const s = query.substring(0, 6) + '19' + query.substring(6);
      id18 = s + getCheckDigit(s);
      isConverted = true;
    }

    const code = id18.substring(0, 6);
    const birth = `${id18.substring(6, 10)}-${id18.substring(10, 12)}-${id18.substring(12, 14)}`;
    const genderCode = parseInt(id18.substring(14, 17), 10);
    const gender = genderCode % 2 === 0 ? '女' : '男';
    const isValid = id18.slice(-1).toUpperCase() === getCheckDigit(id18.substring(0, 17));

    const areaInfo = areaData[code];
    let areaName = '未知代码';
    let historyHtml = '';

    if (areaInfo) {
      areaName = areaInfo.c || (areaInfo.h.length > 0 ? `${areaInfo.h[0]} (历史/已废弃)` : '未知');

      if (historyCheck.checked && areaInfo.h.length > 0) {
        areaInfo.h.forEach(hName => {
          if (hName !== areaInfo.c) {
            historyHtml += `<div class="history-item">历史曾用名: ${escapeHtml(hName)}</div>`;
          }
        });
      }
    }

    html += `<div class="card" style="border-left-color: #28a745;">
      <div class="${isValid ? 'success' : 'error'}">${isValid ? '✓ 合法身份证' : '× 非法身份证(校验码错误)'}</div>
      ${isConverted ? `<div class="meta">15位升级结果: ${id18}</div>` : ''}
      <div><b>生日:</b> ${birth} <b>性别:</b> ${gender}</div>
      <div style="margin-top:5px;"><b>归属地:</b> <span style="color:#007bff;">${escapeHtml(areaName)}</span> <code>(${code})</code></div>
      ${historyHtml}
    </div>`;
  }

  const showHistory = historyCheck.checked;
  const matches = Object.keys(areaData).filter(key => key.startsWith(query));

  matches.slice(0, 20).forEach(code => {
    const info = areaData[code];
    if (!info.c && !showHistory) return;

    let itemHtml = `<div class="card"><div><code>${code}</code> <b>${escapeHtml(info.c || '已废弃/纯历史')}</b></div>`;

    if (showHistory && info.h.length > 0) {
      info.h.forEach(hName => {
        if (hName !== info.c) itemHtml += `<div class="history-item">历史名称: ${escapeHtml(hName)}</div>`;
      });
    }
    itemHtml += '</div>';
    html += itemHtml;
  });

  resultArea.innerHTML = html || '<div class="error">未找到匹配代码</div>';
}

function processTextQuery(query) {
  const showHistory = historyCheck.checked;
  const results = [];

  for (const [code, info] of Object.entries(areaData)) {
    let matched = false;

    if (info.c && info.c.includes(query)) {
      matched = true;
    } else if (showHistory && info.h.some(hName => hName.includes(query))) {
      matched = true;
    }

    if (matched) {
      results.push({ code, ...info });
    }
    if (results.length > 50) break;
  }

  resultArea.innerHTML = results.map(item => `
    <div class="card">
      <div><code>${item.code}</code> <b>${escapeHtml(item.c || '已废弃')}</b></div>
      ${showHistory ? item.h.map(hn => hn !== item.c ? `<div class="history-item">历史曾用名: ${escapeHtml(hn)}</div>` : '').join('') : ''}
    </div>
  `).join('') || '<div class="error">无匹配地名</div>';
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
