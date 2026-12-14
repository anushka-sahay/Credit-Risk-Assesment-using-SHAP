/* Creditscope front end */
(() => {
  'use strict';

  // Same-origin by default (FastAPI serves this page). To point at another host,
  // set window.API_BASE = 'https://your-api.onrender.com' before this script loads.
  const API_BASE = (window.API_BASE || '').replace(/\/$/, '');

  const CX = 180;
  const CY = 185;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = (id) => document.getElementById(id);
  const form = $('form');
  const panel = $('panel');
  const submitBtn = $('submitBtn');
  const btnLabel = $('btnLabel');
  const fill = $('dialFill');
  const needle = $('needle');
  const cutoff = $('cutoff');
  const probNum = $('probNum');
  const verdict = $('verdict');
  const explain = $('explain');
  const alertBox = $('alert');
  const alertText = $('alertText');
  const coldNote = $('coldNote');
  const statProb = $('statProb');
  const statThr = $('statThr');
  const statMargin = $('statMargin');
  const status = $('status');
  const statusText = $('statusText');

  const income = form.elements.person_income;
  const amount = form.elements.loan_amnt;
  const ratio = form.elements.loan_percent_income;

  const INT_FIELDS = ['person_age', 'cb_person_cred_hist_length'];
  const FLOAT_FIELDS = ['person_income', 'person_emp_length', 'loan_amnt', 'loan_int_rate', 'loan_percent_income'];

  const EXAMPLES = {
    low: {
      person_age: 34, person_income: 92000, person_home_ownership: 'MORTGAGE',
      person_emp_length: 9, loan_intent: 'HOMEIMPROVEMENT', loan_grade: 'A',
      loan_amnt: 8000, loan_int_rate: 7.4, cb_person_default_on_file: 'N',
      cb_person_cred_hist_length: 12
    },
    high: {
      person_age: 22, person_income: 21000, person_home_ownership: 'RENT',
      person_emp_length: 0.5, loan_intent: 'DEBTCONSOLIDATION', loan_grade: 'F',
      loan_amnt: 14000, loan_int_rate: 20.1, cb_person_default_on_file: 'Y',
      cb_person_cred_hist_length: 2
    }
  };

  let busy = false;
  let shown = 0;
  let raf = 0;
  let loadingTimer = 0;
  let selfTestTimers = [];

  /* ---------------------------------------------------------------- Dial */

  function svgEl(name, attrs) {
    const el = document.createElementNS(SVG_NS, name);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  }

  function buildTicks() {
    const g = $('ticks');
    for (let i = 0; i <= 40; i++) {
      const pct = i * 2.5;
      const major = i % 10 === 0;
      const a = ((-90 + pct * 1.8) * Math.PI) / 180;
      const r1 = 144;
      const r2 = major ? 157 : 151;
      g.appendChild(svgEl('line', {
        class: major ? 'tick major' : 'tick',
        x1: (CX + r1 * Math.sin(a)).toFixed(2),
        y1: (CY - r1 * Math.cos(a)).toFixed(2),
        x2: (CX + r2 * Math.sin(a)).toFixed(2),
        y2: (CY - r2 * Math.cos(a)).toFixed(2)
      }));
      if (major) {
        const r3 = 172;
        const t = svgEl('text', {
          class: 'tick-label',
          x: (CX + r3 * Math.sin(a)).toFixed(2),
          y: (CY - r3 * Math.cos(a)).toFixed(2)
        });
        t.textContent = String(pct);
        g.appendChild(t);
      }
    }
  }

  const angleFor = (pct) => -90 + pct * 1.8;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function setNeedle(pct) {
    needle.style.transform = `rotate(${angleFor(clamp(pct, 0, 100))}deg)`;
  }

  function setDial(pct) {
    const p = clamp(pct, 0, 100);
    fill.style.strokeDasharray = `${p} 100`;
    setNeedle(p);
  }

  function setCutoff(pct) {
    cutoff.style.transform = `rotate(${angleFor(clamp(pct, 0, 100))}deg)`;
    cutoff.style.opacity = '1';
  }

  // Instrument self-test on load: sweep to full scale and back.
  function selfTest() {
    if (reduceMotion) return;
    selfTestTimers = [
      setTimeout(() => setNeedle(100), 350),
      setTimeout(() => setNeedle(0), 1500)
    ];
  }

  function cancelSelfTest() {
    selfTestTimers.forEach(clearTimeout);
    selfTestTimers = [];
  }

  function countTo(target, ms = 1400) {
    cancelAnimationFrame(raf);
    if (reduceMotion) {
      shown = target;
      probNum.textContent = target.toFixed(1);
      return;
    }
    const from = shown;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const eased = 1 - Math.pow(1 - t, 4);
      shown = from + (target - from) * eased;
      probNum.textContent = shown.toFixed(1);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function restart(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  /* --------------------------------------------------------------- Panel */

  function setState(state) {
    panel.dataset.state = state;
  }

  function startLoading() {
    cancelSelfTest();
    setState('loading');
    verdict.textContent = 'Scoring application';
    explain.textContent = 'The model is working on it.';
    alertBox.hidden = true;
    const probe = () => setNeedle(15 + Math.random() * 65);
    probe();
    loadingTimer = setInterval(probe, 560);
  }

  function stopLoading() {
    clearInterval(loadingTimer);
    loadingTimer = 0;
  }

  function resetPanel() {
    stopLoading();
    cancelSelfTest();
    cancelAnimationFrame(raf);
    shown = 0;
    setState('idle');
    fill.style.strokeDasharray = '0 100';
    setNeedle(0);
    cutoff.style.opacity = '0';
    probNum.textContent = '–';
    verdict.textContent = 'No assessment yet';
    explain.textContent = 'Fill in the application and select Run assessment. The result appears here.';
    alertBox.hidden = true;
    coldNote.hidden = true;
    statProb.textContent = '–';
    statThr.textContent = '–';
    statMargin.textContent = '–';
    statMargin.className = '';
  }

  const sentenceCase = (s) => {
    const t = String(s).trim().toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  };

  function showResult(data) {
    stopLoading();

    const prob = Number(data.default_probability);
    const thr = Number(data.threshold);
    if (!Number.isFinite(prob) || !Number.isFinite(thr)) {
      throw new Error('The server sent a response in an unexpected format.');
    }

    const high = Number(data.default_prediction) === 1;
    const probPct = clamp(prob * 100, 0, 100);
    const thrPct = clamp(thr * 100, 0, 100);
    const label = sentenceCase(data.Result || (high ? 'High risk' : 'Low risk'));
    const diff = probPct - thrPct;

    setState(high ? 'high' : 'low');
    setDial(probPct);
    setCutoff(thrPct);
    countTo(probPct);

    verdict.textContent = label;
    explain.textContent =
      `The model puts the chance of default at ${probPct.toFixed(1)}%. ` +
      `That is ${high ? 'at or above' : 'below'} the ${thrPct.toFixed(1)}% cut-off, ` +
      `so the application is flagged as ${label.toLowerCase()}.`;
    restart(verdict, 'settle');
    restart(explain, 'settle');

    statProb.textContent = `${probPct.toFixed(1)}%`;
    statThr.textContent = `${thrPct.toFixed(1)}%`;
    statMargin.textContent = `${diff >= 0 ? '+' : '\u2212'}${Math.abs(diff).toFixed(1)} pts`;
    statMargin.className = diff >= 0 ? 'bad' : 'good';
  }

  function showError(err) {
    stopLoading();
    cancelAnimationFrame(raf);
    shown = 0;
    setState('error');
    fill.style.strokeDasharray = '0 100';
    setNeedle(0);
    cutoff.style.opacity = '0';
    probNum.textContent = '–';
    verdict.textContent = 'No result';
    explain.textContent = 'Check the details and run the assessment again.';
    alertText.textContent = describeError(err);
    alertBox.hidden = false;
    statProb.textContent = '–';
    statThr.textContent = '–';
    statMargin.textContent = '–';
    statMargin.className = '';
  }

  function describeError(err) {
    if (err && err.name === 'AbortError') return 'The server took too long to respond. Try again in a moment.';
    if (err && err.status === 422) return `The server rejected some inputs: ${err.message}`;
    if (err && err.status >= 500) return 'The model hit an error while scoring. Check the server logs, then try again.';
    if (err instanceof TypeError) return 'Could not reach the server. Check your connection and try again.';
    return (err && err.message) || 'Something went wrong. Try again.';
  }

  /* ---------------------------------------------------------- Validation */

  function fieldControl(field) {
    return field.querySelector('input:not([type="radio"]):not([readonly]), select');
  }

  function messageFor(ctrl) {
    const v = ctrl.validity;
    if (v.valueMissing) return ctrl.tagName === 'SELECT' ? 'Choose an option.' : 'Enter a value.';
    if (v.badInput) return 'Enter a number.';
    if (v.rangeUnderflow || v.rangeOverflow) {
      if (ctrl.dataset.msg) return ctrl.dataset.msg;
      const { min, max } = ctrl;
      if (min !== '' && max !== '') return `Enter a value between ${min} and ${max}.`;
      return min !== '' ? `Enter ${min} or more.` : `Enter ${max} or less.`;
    }
    if (v.stepMismatch) return 'Enter a whole number.';
    return 'Check this value.';
  }

  function checkField(field) {
    const ctrl = fieldControl(field);
    if (ctrl) {
      return ctrl.checkValidity() ? { msg: '', el: ctrl } : { msg: messageFor(ctrl), el: ctrl };
    }
    const radios = field.querySelectorAll('input[type="radio"]');
    if (radios.length && !Array.from(radios).some((r) => r.checked)) {
      return { msg: 'Choose an option.', el: radios[0] };
    }
    return { msg: '', el: radios[0] || null };
  }

  function showFieldError(field, msg) {
    field.classList.toggle('invalid', Boolean(msg));
    const err = field.querySelector('.err');
    if (err) err.textContent = msg;
    const ctrl = fieldControl(field);
    if (ctrl) ctrl.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }

  function validate() {
    let first = null;
    form.querySelectorAll('.field').forEach((field) => {
      if (field.classList.contains('auto')) return;
      const { msg, el } = checkField(field);
      showFieldError(field, msg);
      if (msg && !first) first = el;
    });
    return first;
  }

  function clearErrors() {
    form.querySelectorAll('.field').forEach((f) => showFieldError(f, ''));
  }

  /* -------------------------------------------------------------- Inputs */

  function syncRatio() {
    const inc = parseFloat(income.value);
    const amt = parseFloat(amount.value);
    ratio.value = inc > 0 && Number.isFinite(amt) && amt >= 0 ? (amt / inc).toFixed(2) : '';
  }

  function collectPayload() {
    const out = {};
    new FormData(form).forEach((value, key) => {
      if (INT_FIELDS.includes(key)) out[key] = parseInt(value, 10);
      else if (FLOAT_FIELDS.includes(key)) out[key] = parseFloat(value);
      else out[key] = value;
    });
    return out;
  }

  function fillExample(kind) {
    const data = EXAMPLES[kind];
    if (!data) return;
    Object.entries(data).forEach(([name, value]) => {
      const ctrl = form.elements[name];
      if (ctrl) ctrl.value = String(value);
    });
    syncRatio();
    clearErrors();
    form.querySelectorAll('.field').forEach((f) => {
      f.classList.remove('filled');
      void f.offsetWidth;
      if (!f.classList.contains('auto')) f.classList.add('filled');
    });
  }

  /* ------------------------------------------------------------------ API */

  async function predict(payload, signal) {
    const res = await fetch(`${API_BASE}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    if (!res.ok) {
      let detail = '';
      try {
        const body = await res.json();
        detail = formatDetail(body.detail);
      } catch (_) { /* body was not JSON */ }
      const err = new Error(detail || `Request failed with status ${res.status}.`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  function formatDetail(detail) {
    if (Array.isArray(detail)) {
      return detail
        .map((d) => `${(d.loc || []).slice(1).join('.') || 'input'}: ${d.msg}`)
        .join('; ');
    }
    return typeof detail === 'string' ? detail : '';
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function onSubmit(event) {
    event.preventDefault();
    if (busy) return;

    const firstBad = validate();
    if (firstBad) {
      firstBad.focus();
      return;
    }

    busy = true;
    submitBtn.disabled = true;
    submitBtn.classList.add('is-loading');
    btnLabel.textContent = 'Scoring';
    startLoading();

    if (window.matchMedia('(max-width: 1000px)').matches) {
      panel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }

    const ctrl = new AbortController();
    const abortTimer = setTimeout(() => ctrl.abort(), 90000);
    const coldTimer = setTimeout(() => { coldNote.hidden = false; }, 4000);

    try {
      const [data] = await Promise.all([predict(collectPayload(), ctrl.signal), sleep(700)]);
      showResult(data);
      setStatus('online');
    } catch (err) {
      showError(err);
    } finally {
      clearTimeout(abortTimer);
      clearTimeout(coldTimer);
      coldNote.hidden = true;
      busy = false;
      submitBtn.disabled = false;
      submitBtn.classList.remove('is-loading');
      btnLabel.textContent = 'Run assessment';
    }
  }

  /* --------------------------------------------------------------- Status */

  function setStatus(state) {
    status.dataset.s = state;
    statusText.textContent = {
      connecting: 'Connecting to model',
      online: 'Model ready',
      offline: 'Model unreachable'
    }[state];
  }

  // Also wakes a sleeping free-tier server before the first assessment.
  async function pingHealth() {
    setStatus('connecting');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    try {
      const res = await fetch(`${API_BASE}/health`, { signal: ctrl.signal });
      const body = await res.json();
      setStatus(res.ok && body.model_loaded ? 'online' : 'offline');
    } catch (_) {
      setStatus('offline');
    } finally {
      clearTimeout(timer);
    }
  }

  /* ----------------------------------------------------------------- Init */

  buildTicks();
  resetPanel();
  selfTest();
  pingHealth();

  form.addEventListener('submit', onSubmit);

  const onFieldChange = (e) => {
    const t = e.target;
    if (t === income || t === amount) syncRatio();
    const field = t.closest('.field');
    if (field && field.classList.contains('invalid')) {
      showFieldError(field, checkField(field).msg);
    }
  };
  form.addEventListener('input', onFieldChange);
  form.addEventListener('change', onFieldChange);

  document.querySelectorAll('[data-example]').forEach((btn) => {
    btn.addEventListener('click', () => fillExample(btn.dataset.example));
  });

  $('resetBtn').addEventListener('click', () => {
    form.reset();
    syncRatio();
    clearErrors();
    resetPanel();
    form.elements.person_age.focus();
  });
})();
