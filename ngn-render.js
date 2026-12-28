/* Nurse Acumen NGN renderers — Phase 1 (Dec 25, 2026)
   Overrides render()/showReview() on set pages. Backward compatible with
   single/multiple items and current quiz-v2 API. New types: selectN,
   matrixMC, matrixMR, cloze, clozeTable, ordered.
   Answer payloads: single/multiple/selectN/ordered -> selected:[1-based ints]
   matrixMC -> selected:[colIndex0based per row]
   matrixMR -> selected:[[colIdx...] per row]
   cloze/clozeTable -> selected:[optionIndex0based per blank/row]
   Keys never live here; grading is server-side in quiz-v2. */
(function () {
  var style = document.createElement('style');
  style.textContent =
    '.ngn-table{width:100%;border-collapse:collapse;font-size:.92rem}' +
    '.ngn-table th,.ngn-table td{border:1px solid #c4cdd5;padding:8px;text-align:center}' +
    '.ngn-table th{background:#EAF2FA;color:#043E7D;font-family:Montserrat,sans-serif;font-size:.8rem}' +
    '.ngn-table td:first-child{text-align:left}' +
    '.ngn-table input{width:20px;height:20px;accent-color:#046EC4}' +
    '.option{display:flex;align-items:flex-start;text-align:left}' +
    '.option input[type=radio],.option input[type=checkbox]{width:auto;height:auto;margin:2px 8px 0 0;flex:0 0 auto;accent-color:#046EC4}' +
    '.ngn-cloze select{padding:8px;border:1px solid #046EC4;border-radius:6px;font-size:.95rem;max-width:100%;margin:2px 0}' +
    '.ngn-count{font-weight:700;color:#046EC4;margin-bottom:8px}' +
    '.ngn-order-btn{display:block;width:100%;text-align:left;padding:12px;margin-bottom:8px;border:1px solid #c4cdd5;border-radius:8px;background:#fff;cursor:pointer;font-size:.95rem}' +
    '.ngn-order-btn.picked{border-color:#046EC4;background:#EAF2FA}' +
    '.ngn-points{font-family:Montserrat,sans-serif;font-weight:700}' +
    '.ngn-el-ok{color:#2e7d32}.ngn-el-bad{color:#b02a37}' +
    '@media(max-width:560px){.ngn-table{font-size:.82rem}.ngn-table th,.ngn-table td{padding:6px 4px}}';
  document.head.appendChild(style);

  var LABELS = { single: 'Multiple choice', multiple: 'Select all that apply',
    selectN: 'Select the specified number', matrixMC: 'Matrix — one choice per row',
    matrixMR: 'Matrix — select all that apply per row', cloze: 'Drop-down',
    clozeTable: 'Drop-down table', ordered: 'Ordered response — tap in order' };
  var answers = {}; // id -> payload array

  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }

  function collect(q) { return answers[q.id] || []; }
  function answered(q) {
    var a = collect(q);
    if (!a.length) return false;
    if (q.type === 'matrixMC' || q.type === 'cloze' || q.type === 'clozeTable')
      return a.every(function (v) { return v !== null && v !== undefined; }) &&
             a.length === (q.rows ? q.rows.length : q.blanks.length);
    if (q.type === 'matrixMR') return a.length === q.rows.length;
    if (q.type === 'ordered') return a.length === q.options.length;
    if (q.type === 'selectN') return a.length === q.n;
    return a.length > 0;
  }

  function renderOptions(div, q, multi) {
    q.options.forEach(function (opt, oi) {
      var lab = document.createElement('label'); lab.className = 'option';
      lab.innerHTML = '<input type="' + (multi ? 'checkbox' : 'radio') + '" name="q' + q.id + '" value="' + oi + '"><span>' + String.fromCharCode(65 + oi) + '. ' + esc(opt) + '</span>';
      div.appendChild(lab);
    });
    div.addEventListener('change', function () {
      var sel = [...div.querySelectorAll('input:checked')].map(function (el) { return Number(el.value) + 1; });
      if (q.type === 'selectN') {
        if (sel.length > q.n) { event.target.checked = false; sel = sel.filter(function (v) { return v !== Number(event.target.value) + 1; }); }
        var c = div.querySelector('.ngn-count');
        if (c) c.textContent = 'Selected ' + sel.length + ' of ' + q.n;
      }
      answers[q.id] = sel;
      if (typeof saveAnswer === 'function' && (q.type === 'single' || q.type === 'multiple' || q.type === 'selectN')) saveAnswer(q.id, sel);
    });
  }

  function renderMatrix(div, q, multi) {
    var t = document.createElement('table'); t.className = 'ngn-table';
    var head = '<tr><th></th>' + q.columns.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>';
    var rows = q.rows.map(function (row, ri) {
      return '<tr><td>' + esc(row) + '</td>' + q.columns.map(function (c, ci) {
        return '<td><input type="' + (multi ? 'checkbox' : 'radio') + '" name="q' + q.id + 'r' + ri + '" value="' + ci + '" aria-label="' + esc(row) + ' — ' + esc(c) + '"></td>';
      }).join('') + '</tr>';
    }).join('');
    t.innerHTML = head + rows; div.appendChild(t);
    answers[q.id] = q.rows.map(function () { return multi ? [] : null; });
    t.addEventListener('change', function () {
      answers[q.id] = q.rows.map(function (_, ri) {
        var checked = [...t.querySelectorAll('input[name="q' + q.id + 'r' + ri + '"]:checked')].map(function (el) { return Number(el.value); });
        return multi ? checked : (checked.length ? checked[0] : null);
      });
    });
  }

  function renderCloze(div, q) {
    var p = document.createElement('p'); p.className = 'ngn-cloze stem';
    var parts = String(q.template || q.stem).split(/\{\{\d+\}\}/);
    answers[q.id] = q.blanks.map(function () { return null; });
    parts.forEach(function (part, i) {
      p.appendChild(document.createTextNode(part));
      if (i < q.blanks.length) {
        var sel = document.createElement('select'); sel.dataset.blank = i;
        sel.innerHTML = '<option value="">Select…</option>' + q.blanks[i].options.map(function (o, oi) {
          return '<option value="' + oi + '">' + esc(o) + '</option>'; }).join('');
        sel.onchange = function () { answers[q.id][i] = sel.value === '' ? null : Number(sel.value); };
        p.appendChild(sel);
      }
    });
    // Fallback: blanks without a {{n}} placeholder still get a dropdown.
    q.blanks.forEach(function (b, bi) {
      if (p.querySelector('select[data-blank="' + bi + '"]')) return;
      var lab = document.createElement('span');
      lab.textContent = ' (' + (bi + 1) + ') ';
      var sel = document.createElement('select'); sel.dataset.blank = bi;
      sel.innerHTML = '<option value="">Select…</option>' + b.options.map(function (o, oi) {
        return '<option value="' + oi + '">' + esc(o) + '</option>'; }).join('');
      sel.onchange = function () { answers[q.id][bi] = sel.value === '' ? null : Number(sel.value); };
      p.appendChild(lab); p.appendChild(sel);
    });
    div.appendChild(p);
  }

  function renderClozeTable(div, q) {
    var t = document.createElement('table'); t.className = 'ngn-table ngn-cloze';
    answers[q.id] = q.rows.map(function () { return null; });
    t.innerHTML = q.rows.map(function (row, ri) {
      return '<tr><td>' + esc(row.label) + '</td><td><select data-row="' + ri + '"><option value="">Select…</option>' +
        row.options.map(function (o, oi) { return '<option value="' + oi + '">' + esc(o) + '</option>'; }).join('') + '</select></td></tr>';
    }).join('');
    t.addEventListener('change', function (e) {
      answers[q.id][Number(e.target.dataset.row)] = e.target.value === '' ? null : Number(e.target.value);
    });
    div.appendChild(t);
  }

  function renderOrdered(div, q) {
    var hint = document.createElement('p'); hint.className = 'ngn-count';
    hint.textContent = 'Tap each option in the correct order. Tap again to undo.';
    div.appendChild(hint); answers[q.id] = [];
    q.options.forEach(function (opt, oi) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ngn-order-btn';
      b.textContent = String.fromCharCode(65 + oi) + '. ' + opt;
      b.onclick = function () {
        var a = answers[q.id], pos = a.indexOf(oi + 1);
        if (pos >= 0) a.splice(pos, 1); else a.push(oi + 1);
        [...div.querySelectorAll('.ngn-order-btn')].forEach(function (btn, bi) {
          var p = a.indexOf(bi + 1);
          btn.classList.toggle('picked', p >= 0);
          btn.textContent = (p >= 0 ? (p + 1) + ' — ' : '') + String.fromCharCode(65 + bi) + '. ' + q.options[bi];
        });
      };
      div.appendChild(b);
    });
  }

  window.render = function (questions) {
    answers = {};
    var wrap = document.getElementById('questions'); wrap.innerHTML = '';
    questions.forEach(function (q, i) {
      var div = document.createElement('div'); div.className = 'question';
      div.innerHTML = '<div class="qnum">' + esc(q.clusterLabel || ('Question ' + (i + 1))) + ' • ' + (LABELS[q.type] || q.type) + '</div>' +
        (q.type === 'cloze' ? '' : '<div class="stem">' + esc(q.stem) + '</div>');
      if (q.type === 'selectN') {
        var c = document.createElement('p'); c.className = 'ngn-count';
        c.textContent = 'Selected 0 of ' + q.n; div.appendChild(c); renderOptions(div, q, true);
      } else if (q.type === 'matrixMC') renderMatrix(div, q, false);
      else if (q.type === 'matrixMR') renderMatrix(div, q, true);
      else if (q.type === 'cloze') renderCloze(div, q);
      else if (q.type === 'clozeTable') renderClozeTable(div, q);
      else if (q.type === 'ordered') renderOrdered(div, q);
      else renderOptions(div, q, q.type === 'multiple');
      wrap.appendChild(div);
    });
    var finish = document.createElement('button');
    finish.textContent = 'FINISH';
    finish.style.cssText = "width:100%;padding:14px;background:#FF914D;color:#fff;border:none;border-radius:8px;font-size:1rem;font-weight:700;cursor:pointer;font-family:'Montserrat',sans-serif;letter-spacing:0.02em;";
    finish.onclick = async function () {
      if (questions.some(function (q) { return !answered(q); })) {
        alert('Please answer every question before submitting.'); return;
      }
      if (typeof saveQueues !== 'undefined') await Promise.allSettled([...saveQueues.values()]);
      finish.disabled = true; finish.textContent = 'SUBMITTING…';
      try {
        var res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'submit', code: accessCode, email: learnerEmail, attemptToken: attemptToken,
            answers: questions.map(function (q) { return { id: q.id, selected: collect(q) }; }) }) });
        var data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Your quiz could not be submitted.');
        window.__review = data.review || null;
      } catch (err) {
        alert(err.message); finish.disabled = false; finish.textContent = 'FINISH'; return;
      }
      showReview(window.__review);
      finish.textContent = 'SUBMITTED'; finish.style.background = '#8a97a3';
    };
    wrap.appendChild(finish);
  };

  /* Points for legacy single/multiple from review payload (NCSBN plus/minus).
     New types use server-provided points/maxPoints/elements when present. */
  function legacyPoints(r) {
    if (r.type === 'multiple') {
      var pts = 0;
      (r.selected || []).forEach(function (s) { pts += (r.correct || []).includes(s) ? 1 : -1; });
      return { points: Math.max(0, pts), max: (r.correct || []).length };
    }
    return { points: r.isCorrect ? 1 : 0, max: 1 };
  }

  window.showReview = function (review) {
    var done = document.getElementById('done'); done.style.display = 'block';
    if (!review) return;
    var totals = review.results.reduce(function (acc, r) {
      var p = (typeof r.points === 'number') ? { points: r.points, max: r.maxPoints } : legacyPoints(r);
      r._points = p.points; r._max = p.max;
      acc.points += p.points; acc.max += p.max; return acc;
    }, { points: 0, max: 0 });
    var pct = totals.max ? Math.round(100 * totals.points / totals.max) : review.percentage;
    done.innerHTML = '<h2>Your score: ' + pct + '%</h2><p>' + totals.points + ' of ' + totals.max +
      ' points (partial credit applied)</p>';
    var wrap = document.createElement('div'); wrap.id = 'review';
    var letters = function (arr) { return (arr || []).map(function (n) { return String.fromCharCode(64 + n); }).join(', '); };
    review.results.forEach(function (r, i) {
      var div = document.createElement('div'); div.className = 'question';
      var full = r._points === r._max, none = r._points === 0;
      div.style.borderLeftColor = full ? '#2e7d32' : (none ? '#b02a37' : '#FF914D');
      var body = '<div class="qnum">' + esc(r.clusterLabel || ('Question ' + (i + 1))) + ' • ' +
        (full ? 'Correct' : none ? 'Incorrect' : 'Partial credit') +
        ' • <span class="ngn-points">' + r._points + '/' + r._max + ' pts</span></div>' +
        '<div class="stem">' + esc(r.stem) + '</div>';
      if (Array.isArray(r.elements) && r.elements.length) {
        body += '<ul>' + r.elements.map(function (e) {
          return '<li class="' + (e.correct ? 'ngn-el-ok' : 'ngn-el-bad') + '">' +
            (e.correct ? '✓' : '✗') + ' ' + esc(e.label) +
            (e.correct ? '' : ' — correct: ' + esc(e.correctLabel || '')) + '</li>';
        }).join('') + '</ul>';
      } else if (r.type === 'single' || r.type === 'multiple' || !r.type) {
        body += '<p><strong>Your answer:</strong> ' + letters(r.selected) + '</p>';
        if (!full) body += '<p><strong>Correct answer:</strong> ' + letters(r.correct) + '</p>';
      }
      if (!full && r.rationale && !window.__hideRationales)
        body += '<p style="margin-top:10px"><strong>Rationale:</strong> ' + esc(r.rationale) + '</p>';
      div.innerHTML = body; wrap.appendChild(div);
    });
    done.after(wrap);
    done.scrollIntoView({ behavior: 'smooth' });
  };
})();
