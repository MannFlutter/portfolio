(function () {
  var STORE_KEY = 'xf_deposits_v1';
  var AUTH_KEY = 'xf_admin_session_v1';
  var PAGE_SIZE = 8;
  var NETWORK_LABELS = {
    ln: 'Lightning',
    chain: 'On-Chain',
    cash: 'CashApp',
    speed: 'Speed Wallet',
  };

  var page = 1;
  var pages = 1;
  var current = null;
  var searchTimer = null;

  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function toast(message) {
    var el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(window._t);
    window._t = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }
  function show(id) {
    ['vLogin', 'vList', 'vDetail'].forEach(function (view) {
      $(view).classList.toggle('hide', view !== id);
    });
    window.scrollTo(0, 0);
  }
  function fmt(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }
  function amount(value) {
    if (!value) return '—';
    return String(value).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  }
  function isAuthed() {
    try { return !!sessionStorage.getItem(AUTH_KEY); } catch (_e) { return false; }
  }
  function setAuthed(email) {
    try {
      if (email) sessionStorage.setItem(AUTH_KEY, email);
      else sessionStorage.removeItem(AUTH_KEY);
    } catch (_e) { /* ignore */ }
  }
  function loadAll() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_e) { /* ignore */ }
    var now = Date.now();
    var t1 = new Date(now - 3600 * 1000).toISOString();
    var t2 = new Date(now - 1800 * 1000).toISOString();
    var sample = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        username: 'lucky7',
        network: 'ln',
        networkLabel: 'Lightning',
        currency: 'BTC',
        status: 'paid',
        amountBtc: '0.00200000',
        speedReference: 'spd_demo000001',
        expiresAt: new Date(now - 3000 * 1000).toISOString(),
        paidAt: t1,
        credited: true,
        creditedAt: t1,
        createdAt: t1,
        updatedAt: t1,
        events: [
          { id: 'e1', type: 'checkout.created', createdAt: t1, payload: { network: 'ln' } },
          { id: 'e2', type: 'payment.confirmed', createdAt: t1, payload: { amountBtc: '0.00200000' } },
          { id: 'e3', type: 'deposit.credited', createdAt: t1, payload: {} },
        ],
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        username: 'player_01',
        network: 'cash',
        networkLabel: 'CashApp',
        currency: 'BTC',
        status: 'paid',
        amountBtc: '0.00100000',
        speedReference: 'spd_demo000002',
        expiresAt: new Date(now - 1200 * 1000).toISOString(),
        paidAt: t2,
        credited: false,
        creditedAt: null,
        createdAt: t2,
        updatedAt: t2,
        events: [
          { id: 'e4', type: 'checkout.created', createdAt: t2, payload: { network: 'cash' } },
          { id: 'e5', type: 'payment.confirmed', createdAt: t2, payload: { amountBtc: '0.00100000' } },
        ],
      },
    ];
    saveAll(sample);
    return sample;
  }
  function saveAll(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (_e) { /* ignore */ }
  }
  function labelOf(row) {
    return row.networkLabel || NETWORK_LABELS[row.network] || row.network;
  }
  function sumBtc(list) {
    var sats = 0;
    list.forEach(function (row) {
      if (row.status === 'paid' && row.amountBtc) {
        var parts = String(row.amountBtc).split('.');
        var whole = parseInt(parts[0] || '0', 10) || 0;
        var frac = parseInt((parts[1] || '').padEnd(8, '0').slice(0, 8), 10) || 0;
        sats += whole * 1e8 + frac;
      }
    });
    var wholeOut = Math.floor(sats / 1e8);
    var fracOut = String(sats % 1e8).padStart(8, '0');
    return wholeOut + '.' + fracOut;
  }
  function filtered(all) {
    var q = $('fq').value.trim().toLowerCase();
    var st = $('fst').value;
    var nw = $('fnw').value;
    return all
      .filter(function (row) {
        if (q && String(row.username || '').toLowerCase().indexOf(q) === -1) return false;
        if (st && row.status !== st) return false;
        if (nw && row.network !== nw) return false;
        return true;
      })
      .sort(function (a, b) { return Date.parse(b.createdAt) - Date.parse(a.createdAt); });
  }
  function renderList() {
    var all = loadAll();
    var paid = all.filter(function (r) { return r.status === 'paid'; }).length;
    var pending = all.filter(function (r) { return r.status === 'pending'; }).length;
    var totalBtc = sumBtc(all);
    var rows = filtered(all);
    pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (page > pages) page = pages;
    var slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    $('stats').innerHTML =
      '<div class="stat"><small>Total deposits</small><div>' + esc(all.length) + '</div></div>' +
      '<div class="stat"><small>Paid</small><div>' + esc(paid) + '</div></div>' +
      '<div class="stat"><small>Pending</small><div>' + esc(pending) + '</div></div>' +
      '<div class="stat"><small>Total received (BTC)</small><div>' + esc(amount(totalBtc)) + '</div></div>';

    $('tb').innerHTML = slice.length ? slice.map(function (row) {
      return '<tr class="row" data-id="' + esc(row.id) + '"><td>' + esc(fmt(row.createdAt)) + '</td><td><b>' +
        esc(row.username) + '</b></td><td>' + esc(labelOf(row)) + '</td><td>' + esc(amount(row.amountBtc)) +
        '</td><td><span class="badge b-' + esc(row.status) + '">' + esc(row.status) + '</span></td><td>' +
        (row.credited ? '✔' : '—') + '</td><td>' + esc(row.speedReference || '—') + '</td></tr>';
    }).join('') : '<tr><td class="empty" colspan="7">No deposits found.</td></tr>';

    $('pginfo').textContent = 'Page ' + page + ' of ' + pages + ' · ' + rows.length + ' results';
    $('prev').disabled = page <= 1;
    $('next').disabled = page >= pages;
  }
  function draw(deposit) {
    current = deposit;
    var rows = [
      ['Deposit ID', deposit.id],
      ['Username', deposit.username],
      ['Status', deposit.status],
      ['Currency', 'BTC'],
      ['Network', labelOf(deposit)],
      ['Amount', deposit.amountBtc ? amount(deposit.amountBtc) + ' BTC' : '—'],
      ['Speed reference', deposit.speedReference || '—'],
      ['Created', fmt(deposit.createdAt)],
      ['Paid at', fmt(deposit.paidAt)],
      ['Credited to game', deposit.credited ? 'Yes' : 'No'],
    ];
    if (deposit.creditedAt) rows.push(['Credited at', fmt(deposit.creditedAt)]);
    $('kv').innerHTML = rows.map(function (row) {
      if (row[0] === 'Status') {
        return '<div><span>Status</span><span class="badge b-' + esc(row[1]) + '">' + esc(row[1]) + '</span></div>';
      }
      return '<div><span>' + esc(row[0]) + '</span><span>' + esc(row[1]) + '</span></div>';
    }).join('');

    var events = Array.isArray(deposit.events) ? deposit.events : [];
    $('tl').innerHTML = events.length ? events.map(function (ev) {
      var note = ev.payload && ev.payload.ignored ? ' (ignored)' : '';
      return '<div class="ev"><b>' + esc(ev.type + note) + '</b><br><small>' + esc(fmt(ev.createdAt)) + '</small></div>';
    }).join('') : '<p class="empty">No events recorded.</p>';

    var box = $('credit');
    box.innerHTML = '';
    if (deposit.status === 'paid') {
      var hint = document.createElement('p');
      hint.textContent = 'Credits are added by your team. This only records that the deposit was credited.';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = deposit.credited ? 'btn gray' : 'btn';
      btn.textContent = deposit.credited ? 'Mark as not credited' : 'Mark as credited';
      btn.addEventListener('click', function () {
        var all = loadAll();
        var item = all.find(function (d) { return d.id === deposit.id; });
        if (!item) return;
        var next = !item.credited;
        var now = new Date().toISOString();
        item.credited = next;
        item.creditedAt = next ? now : null;
        item.updatedAt = now;
        item.events = Array.isArray(item.events) ? item.events : [];
        item.events.push({ id: String(Date.now()), type: next ? 'deposit.credited' : 'deposit.credit_cleared', createdAt: now, payload: {} });
        saveAll(all);
        draw(item);
        toast(item.credited ? 'Marked credited' : 'Cleared');
      });
      box.appendChild(hint);
      box.appendChild(btn);
    }
  }
  function openDetail(id) {
    var deposit = loadAll().find(function (d) { return d.id === id; });
    if (!deposit) { toast('Deposit not found'); return; }
    draw(deposit);
    show('vDetail');
  }
  function csvCell(value) {
    var text = value == null ? '' : String(value);
    if (/^[=+\-@]/.test(text)) text = "'" + text;
    if (/[",\r\n]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
    return text;
  }
  function logout() {
    setAuthed('');
    show('vLogin');
  }

  $('login-form').addEventListener('submit', function (event) {
    event.preventDefault();
    $('err').textContent = '';
    var email = $('em').value.trim();
    var password = $('pw').value;
    if (!email || !email.includes('@') || password.length < 4) {
      $('err').textContent = 'Enter a valid email and password';
      return;
    }
    setAuthed(email);
    $('pw').value = '';
    page = 1;
    show('vList');
    renderList();
  });
  $('logout').addEventListener('click', logout);
  $('logout-2').addEventListener('click', logout);
  $('fq').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { page = 1; renderList(); }, 150);
  });
  $('fst').addEventListener('change', function () { page = 1; renderList(); });
  $('fnw').addEventListener('change', function () { page = 1; renderList(); });
  $('prev').addEventListener('click', function () { if (page > 1) { page -= 1; renderList(); } });
  $('next').addEventListener('click', function () { if (page < pages) { page += 1; renderList(); } });
  $('tb').addEventListener('click', function (event) {
    var row = event.target.closest('tr[data-id]');
    if (row) openDetail(row.getAttribute('data-id'));
  });
  $('back').addEventListener('click', function () { show('vList'); renderList(); });
  $('export').addEventListener('click', function () {
    var rows = filtered(loadAll());
    var header = ['id', 'username', 'network', 'status', 'amount_btc', 'speed_reference', 'created', 'paid', 'credited'];
    var lines = [header.join(',')].concat(rows.map(function (r) {
      return [
        r.id, r.username, labelOf(r), r.status, r.amountBtc || '',
        r.speedReference || '', r.createdAt || '', r.paidAt || '', r.credited ? 'true' : 'false',
      ].map(csvCell).join(',');
    }));
    var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'deposits.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  });

  if (isAuthed()) {
    show('vList');
    renderList();
  } else {
    show('vLogin');
  }
})();
