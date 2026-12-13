// Token Launch Radar dashboard. Data arrives in data.js (window.RADAR),
// written by main.ts from the sealed snapshot. The farm-plan templates ship
// in that data too, so the steps expanded here are the same strings the
// board carries. Views: board (#/), detail (#/p/<slug>), a category board
// (#/c/<category>) and the watchlist alone (#/watch).
(function () {
  'use strict';
  var D = window.RADAR;
  var M = D.meta;

  // Row arrays: [rank, slug, name, cat, chains, tvl, growth, age, value,
  // multiple, momentum, maturity, readiness, watch, core, stepKeys]
  function decode(r) {
    return {
      rank: r[0], slug: r[1], name: r[2], category: D.cats[r[3]],
      chains: r[4].map(function (i) { return D.chains[i]; }),
      tvl: r[5], growth: r[6], age: r[7], value: r[8], multiple: r[9],
      momentum: r[10], maturity: r[11], readiness: r[12],
      watch: r[13] === 1, core: r[14], stepKeys: r[15],
    };
  }
  var rows = D.rows.map(decode);
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  function money(n) { return '$' + n.toLocaleString('en-US'); }
  function compact(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return money(n);
  }
  function pct(g) {
    if (g === null) return '<span class="flat">—</span>';
    var cls = g > 0.05 ? 'up' : g < -0.05 ? 'down' : 'flat';
    return '<span class="' + cls + '">' + (g > 0 ? '+' : '') + g.toFixed(1) + '%</span>';
  }
  function ageText(days) {
    if (days === null) return '—';
    if (days >= 730) return (days / 365).toFixed(1) + ' yr';
    if (days >= 60) return Math.round(days / 30.4) + ' mo';
    return days + ' d';
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // Farm plans: same templates and parameters the model used for board.json.
  function gasNote(chain) {
    if (chain === 'Ethereum') return 'budget $15-40 per transaction on mainnet, so batch actions monthly';
    if (chain === 'Solana') return 'fees are under $0.10 a transaction on Solana';
    if (chain === 'Bitcoin') return 'budget $5-20 per transaction and allow an hour for confirmations';
    return 'fees run about $0.05-0.50 a transaction on this chain';
  }
  function farmSteps(r) {
    var top = Math.max(25, Math.round(r.core / 10 / 25) * 25);
    var params = {
      name: r.name,
      chain: r.chains[0] || 'its home chain',
      chain2: r.chains[1] || r.chains[0] || 'its home chain',
      amt: money(r.core), top: money(top), top10: money(top * 10),
      gas: gasNote(r.chains[0] || ''), tvl: money(r.tvl),
    };
    return r.stepKeys.map(function (ki) {
      var t = D.templates[D.templateKeys[ki]];
      return t.replace(/\{(\w+)\}/g, function (_, k) { return params[k] || ''; });
    });
  }

  // ------------------------------------------------------------ chrome
  function renderChrome() {
    var total = rows.reduce(function (a, r) { return a + r.value; }, 0);
    document.getElementById('stats').innerHTML =
      stat(rows.length, 'pre-token protocols') +
      stat(M.covered + '/' + M.watchlist, 'watchlist covered') +
      stat(compact(total), 'total implied value') +
      stat(M.live, 'traded comps');
    document.getElementById('model').innerHTML =
      '<div class="formula">implied value = TVL × category multiple × momentum × maturity</div>' +
      '<p>The multiple is calibrated, not asserted: for each category it is the median ' +
      'market-cap/TVL of protocols whose token <b>already trades</b> in this snapshot ' +
      '(global median <b>' + M.global.toFixed(3) + '×</b> over ' + M.live + ' live tokens), ' +
      'blended toward that global figure in log space so a category with one traded comp ' +
      'cannot carry a board. <b>Momentum</b> rewards TVL growth over 7 days, capped at ±15%. ' +
      '<b>Maturity</b> rewards years run with no token. Rank is implied value alone; the ' +
      'readiness score beside it is a separate farming-priority signal.</p>';
    renderCalibration();
    document.getElementById('method').innerHTML =
      '<b>Who is on the board.</b> Every protocol in the ' + M.as_of + ' snapshot that records ' +
      'no token and is not a wrapped, staked, bridged or custodial product of one that trades, ' +
      'versioned forks and exchange products included in that exclusion: ' + rows.length +
      ' of ' + M.protocols + ' protocols, all ' + M.watchlist + ' watchlist names among them. ' +
      'Protocols whose token already trades are never ranked here; they appear only in the ' +
      'calibration table above. <b>Caveats.</b> “Records no token” is DefiLlama’s record, not ' +
      'proof none exists. Implied value is this model’s claim about a launch at today’s record, ' +
      'not a prediction that a token will launch, and farm plans are sized from TVL tiers, ' +
      'not financial advice.';
  }
  function stat(v, label) {
    return '<div class="stat"><b>' + v + '</b><span>' + label + '</span></div>';
  }
  function renderCalibration() {
    var shown = D.calib.filter(function (c) { return c[1] >= 2; });
    var html = '<h3>Calibration — protocols whose token already trades</h3>' +
      '<p class="note">These ' + M.live + ' live-token protocols are the yardstick, kept off the ' +
      'board itself. Each category multiple below is their median market-cap/TVL, blended ' +
      'toward the global median ' + M.global.toFixed(3) + '× in log space (prior weight 8) ' +
      'and capped at 0.90×. Categories with fewer than two traded comps, and categories with ' +
      'none, sit at or near the global figure.</p><div class="calib"><table><thead><tr>' +
      '<th class="l">Category</th><th>Comps</th><th>Median</th><th>Used</th></tr></thead><tbody>';
    shown.forEach(function (c) {
      html += '<tr><td class="l">' + esc(c[0]) + '</td><td>' + c[1] + '</td><td>' +
        c[2].toFixed(3) + '×</td><td>' + c[3].toFixed(3) + '×</td></tr>';
    });
    html += '</tbody></table></div>';
    document.getElementById('calibration').innerHTML = html;
  }

  // ------------------------------------------------------------ board view
  var state = { q: '', cat: '', chain: '', watch: false, sort: 'rank' };
  function boardView() {
    var cats = Array.from(new Set(rows.map(function (r) { return r.category; }))).sort();
    var chains = Array.from(new Set([].concat.apply([], rows.map(function (r) { return r.chains; })))).sort();
    function opts(list, cur, all) {
      return '<option value="">' + all + '</option>' + list.map(function (x) {
        return '<option' + (x === cur ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
    }
    document.getElementById('view').innerHTML =
      '<div class="controls">' +
      '<input id="q" type="search" placeholder="Search protocol…" value="' + esc(state.q) + '">' +
      '<label>Category <select id="cat">' + opts(cats, state.cat, 'All categories') + '</select></label>' +
      '<label>Chain <select id="chain">' + opts(chains, state.chain, 'All chains') + '</select></label>' +
      '<label>Sort <select id="sort">' +
      [['rank', 'Implied value'], ['tvl', 'TVL'], ['growth', '7d growth'],
       ['age', 'Age'], ['readiness', 'Readiness']].map(function (o) {
        return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label>' +
      '<label class="toggle"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') +
      '> Watchlist only ($50M floor)</label>' +
      '<span class="count" id="count"></span></div>' +
      '<table><thead><tr><th class="l">Rank</th><th class="l">Protocol</th>' +
      '<th class="l">Category</th><th class="l">Chains</th><th>TVL</th><th>7d</th>' +
      '<th>Age</th><th>Multiple</th><th>Implied value</th><th>Readiness</th></tr></thead>' +
      '<tbody id="tbody"></tbody></table>';
    ['q', 'cat', 'chain', 'sort', 'watch'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function (e) {
        state[id] = id === 'watch' ? e.target.checked : e.target.value;
        renderRows();
      });
    });
    renderRows();
  }
  function visibleRows() {
    var q = state.q.toLowerCase();
    var out = rows.filter(function (r) {
      return (!q || r.name.toLowerCase().indexOf(q) >= 0 || r.slug.indexOf(q) >= 0) &&
        (!state.cat || r.category === state.cat) &&
        (!state.chain || r.chains.indexOf(state.chain) >= 0) &&
        (!state.watch || r.watch);
    });
    var key = { rank: 'rank', tvl: 'tvl', growth: 'growth', age: 'age', readiness: 'readiness' }[state.sort];
    out.sort(function (a, b) {
      if (key === 'rank') return a.rank - b.rank;
      var av = a[key] === null ? -Infinity : a[key];
      var bv = b[key] === null ? -Infinity : b[key];
      return bv - av || a.rank - b.rank;
    });
    return out;
  }
  function chainText(r) {
    var head = r.chains.slice(0, 2).join(', ');
    return r.chains.length > 2 ? head + ' +' + (r.chains.length - 2) : head;
  }
  function renderRows() {
    var list = visibleRows();
    document.getElementById('count').innerHTML =
      'Showing <b>' + list.length + '</b> of ' + rows.length + ' protocols';
    document.getElementById('tbody').innerHTML = list.map(function (r) {
      return '<tr data-slug="' + r.slug + '"' + (r.rank <= 3 ? ' class="top3"' : '') + '>' +
        '<td class="l rank">#' + r.rank + '</td>' +
        '<td class="l"><span class="pname">' + esc(r.name) + '</span>' +
        (r.watch ? '<span class="badge watch">WATCHLIST</span>' : '') +
        '<span class="pslug">' + r.slug + '</span></td>' +
        '<td class="l"><span class="badge cat">' + esc(r.category) + '</span></td>' +
        '<td class="l chains">' + esc(chainText(r)) + '</td>' +
        '<td>' + compact(r.tvl) + '</td><td>' + pct(r.growth) + '</td>' +
        '<td>' + ageText(r.age) + '</td><td>' + r.multiple.toFixed(3) + '×</td>' +
        '<td class="value">' + compact(r.value) + '</td>' +
        '<td><span class="meter"><i style="width:' + r.readiness + '%"></i></span>' +
        r.readiness + '</td></tr>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('#tbody tr'), function (tr) {
      tr.addEventListener('click', function () {
        location.hash = '#/p/' + tr.getAttribute('data-slug');
      });
    });
  }

  // ------------------------------------------------------------ detail view
  function detailView(r) {
    var steps = farmSteps(r).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    document.getElementById('view').innerHTML =
      '<a class="back" href="#/">← Back to the board</a>' +
      '<div class="detail-head"><div><h2>' + esc(r.name) +
      (r.watch ? '<span class="badge watch">WATCHLIST</span>' : '') + '</h2>' +
      '<div class="slug">#' + r.rank + ' · ' + r.slug + ' · ' + esc(r.category) + '</div></div>' +
      '<div class="bigvalue"><b>' + compact(r.value) + '</b><span>implied launch value</span></div></div>' +
      '<div class="grid"><div>' +
      '<section class="panel"><h3>How the model gets there</h3>' +
      '<div class="equation">' + compact(r.tvl) + ' <span class="op">TVL ×</span> ' +
      r.multiple.toFixed(3) + '× <span class="op">category multiple ×</span> ' +
      r.momentum.toFixed(3) + ' <span class="op">momentum ×</span> ' +
      r.maturity.toFixed(3) + ' <span class="op">maturity =</span> ' +
      '<span class="res">' + compact(r.value) + '</span></div>' +
      '<p class="note">The ' + r.multiple.toFixed(3) + '× multiple is the ' + esc(r.category) +
      ' calibration from traded comps, blended toward the global ' + M.global.toFixed(3) +
      '×. Momentum reads the 7-day TVL change (' +
      (r.growth === null ? 'unreported, neutral' : (r.growth > 0 ? '+' : '') + r.growth.toFixed(1) + '%') +
      '); maturity reads ' + (r.age === null ? 'an unreported listing date, neutral' :
        ageText(r.age) + ' tracked with no token') + '.</p></section>' +
      '<section class="panel" style="margin-top:18px"><h3>Facts from the snapshot</h3>' +
      '<div class="facts">' +
      fact('TVL', money(r.tvl)) + fact('7-day change', r.growth === null ? '—' :
        (r.growth > 0 ? '+' : '') + r.growth.toFixed(2) + '%') +
      fact('Age tracked', r.age === null ? '—' : r.age + ' days') +
      fact('Readiness', r.readiness + ' / 100') +
      fact('Chains', esc(r.chains.join(', '))) +
      fact('Farm core size', money(r.core)) +
      '</div></section></div>' +
      '<section class="panel"><h3>Farm plan — ' + farmSteps(r).length + ' steps</h3>' +
      '<ol class="steps">' + steps + '</ol>' +
      '<p class="note">Sized for a ' + money(r.core) + ' core position. ' +
      'Records no token is the snapshot’s word, not proof none exists; ' +
      'check the protocol’s own channels before depositing.</p></section></div>';
    window.scrollTo(0, 0);
  }
  function fact(k, v) {
    return '<div class="fact"><span>' + k + '</span><b>' + v + '</b></div>';
  }

  // ------------------------------------------------------------ router
  function route() {
    var h = location.hash || '#/';
    var m;
    if ((m = h.match(/^#\/p\/(.+)$/)) && bySlug[decodeURIComponent(m[1])]) {
      detailView(bySlug[decodeURIComponent(m[1])]);
    } else if ((m = h.match(/^#\/c\/(.+)$/))) {
      state.cat = decodeURIComponent(m[1]); state.watch = false; boardView();
    } else if (h === '#/watch') {
      state.watch = true; state.cat = ''; boardView();
    } else {
      boardView();
    }
  }
  window.Radar = { farmSteps: farmSteps, rows: rows };
  if (typeof document !== 'undefined' && document.getElementById('view')) {
    renderChrome();
    window.addEventListener('hashchange', route);
    route();
  }
})();
