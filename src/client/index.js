import { t, getLocale } from '/i18n.js';
import { pendingLaunch, submitResult, cancelLaunch } from '../shared/handoff.js';
import { normalizeBarcode } from '../shared/barcode.js';
import { createCamera } from './camera.js';
import { lookupProduct } from './lookup.js';

const tr = (key) => t('extensions.pantry-scanner.' + key);
function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  return node;
}
function button(label, type = 'secondary') {
  const node = element('button', 'btn btn--' + type, tr(label));
  node.type = 'button';
  return node;
}

export function render(container, { user, signal }) {
  let storage;
  try { storage = window.sessionStorage; } catch { /* unavailable */ }
  const userId = user?.id;
  const launch = storage && pendingLaunch(storage, userId);
  let result = null;
  let leavingWithResult = false;
  let lookupController;
  let sequence = 0;
  const toolbar = element('div', 'page-toolbar page-toolbar--narrow');
  toolbar.append(element('h1', 'page-toolbar__title', tr('title')));
  const body = element('div', 'app-page__body');
  const section = element('section', 'page-section page-measure scanner-section');
  body.append(section);
  section.append(element('p', 'form-hint', tr('instructions')));
  if (!launch) section.append(element('p', 'form-hint', tr('standalone')));
  const preview = element('div', 'scanner-preview');
  preview.hidden = true;
  const video = element('video', 'scanner-video');
  video.setAttribute('playsinline', '');
  video.muted = true;
  video.autoplay = true;
  preview.append(video, element('div', 'scanner-target'));
  const cameraButton = button('cameraStart');
  const torchButton = button('torchOn');
  torchButton.hidden = true;
  torchButton.setAttribute('aria-pressed', 'false');
  const cameraActions = element('div', 'scanner-actions');
  cameraActions.append(cameraButton, torchButton);
  const torchStatus = element('p', 'form-hint');
  torchStatus.setAttribute('role', 'status');
  const cameraStatus = element('p', 'form-hint');
  cameraStatus.setAttribute('role', 'status');
  section.append(preview, cameraActions, cameraStatus, torchStatus);

  const form = element('form', 'scanner-manual');
  const group = element('div', 'form-group scanner-field');
  const label = element('label', 'form-label', tr('barcodeLabel'));
  label.htmlFor = 'pantry-scanner-barcode';
  const input = element('input', 'form-input');
  input.id = label.htmlFor;
  input.type = 'text';
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.maxLength = 13;
  input.spellcheck = false;
  group.append(label, input);
  const search = button('lookup', 'primary');
  search.type = 'submit';
  form.append(group, search);
  section.append(form);
  const status = element('p', 'scanner-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  section.append(status);

  const summary = element('div', 'scanner-result');
  summary.hidden = true;
  const source = element('p', 'scanner-source');
  const name = element('h2', 'scanner-name');
  const format = element('p', 'scanner-format');
  const rememberLabel = element('label', 'scanner-remember');
  const remember = element('input');
  remember.type = 'checkbox';
  const rememberText = element('span', '', tr('remember'));
  rememberLabel.append(remember, rememberText);
  const hint = element('p', 'form-hint', tr('rememberHint'));
  const next = button('continue', 'primary');
  const updateCatalog = button('updateCatalog');
  updateCatalog.hidden = true;
  const retry = button('retry');
  const actions = element('div', 'scanner-actions');
  actions.append(next, updateCatalog, retry);
  summary.append(source, name, format, rememberLabel, hint, actions);
  section.append(summary);
  const credit = element('a', 'form-hint', tr('attribution'));
  credit.href = 'https://world.openfoodfacts.org/';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';
  const back = button('cancel');
  section.append(credit, back);
  container.replaceChildren(toolbar, body);

  const reset = () => {
    result = null;
    summary.hidden = true;
    remember.checked = false;
    updateCatalog.hidden = true;
    next.disabled = false;
    status.textContent = '';
  };
  let cameraState = 'idle';
  const camera = createCamera({ video, signal,
    onCode(code) { input.value = code; void find(); },
    onState(state) {
      cameraState = state;
      preview.hidden = !['loading', 'active'].includes(state);
      cameraButton.textContent = tr(preview.hidden ? 'cameraStart' : 'cameraStop');
      cameraStatus.textContent = state === 'loading' ? tr('cameraLoading') : state === 'active' ? tr('cameraActive')
        : state === 'error' ? tr('cameraError') : '';
    },
    onTorch({ supported, enabled, busy, error }) {
      torchButton.hidden = !supported;
      torchButton.disabled = busy;
      torchButton.textContent = tr(enabled ? 'torchOff' : 'torchOn');
      torchButton.setAttribute('aria-pressed', String(enabled));
      torchStatus.textContent = error ? tr('torchError') : '';
    },
  });
  async function find() {
    camera.stop();
    lookupController?.abort();
    const id = ++sequence;
    reset();
    const code = normalizeBarcode(input.value);
    if (!code) { status.textContent = tr('invalid'); input.setAttribute('aria-invalid', 'true'); return; }
    input.removeAttribute('aria-invalid');
    input.value = code;
    const controller = new AbortController();
    lookupController = controller;
    // Keep timeout distinct from navigation or superseded lookups.
    const timeout = setTimeout(() => controller.abort('timeout'), 8000);
    search.disabled = true;
    status.textContent = tr('looking');
    let answer;
    try {
      answer = await lookupProduct(code, getLocale(), { signal: controller.signal });
      if (controller.signal.reason === 'timeout') answer = {
        state: 'unavailable', result: { version: 1, barcode: code, source: 'unknown', remember: false },
      };
    } catch {
      answer = { state: 'unavailable', result: { version: 1, barcode: code, source: 'unknown', remember: false } };
    } finally { clearTimeout(timeout); }
    if (signal.aborted || id !== sequence) return;
    search.disabled = false;
    if (!answer?.result) { status.textContent = tr(answer?.state === 'denied' ? 'denied' : 'unavailable'); return; }
    result = answer.result;
    status.textContent = ['unknown', 'unavailable'].includes(answer.state) ? tr(answer.state) : '';
    source.textContent = ['local', 'off'].includes(answer.state) ? tr(answer.state) : '';
    name.textContent = result.name ?? '';
    let quantity = result.quantity;
    try { if (quantity != null) quantity = new Intl.NumberFormat(getLocale()).format(quantity); } catch { /* plain numeric fallback */ }
    format.textContent = quantity != null ? tr('format') + ': ' + quantity + ' ' + result.unit : '';
    summary.hidden = false;
    const allowed = !!launch && !!pendingLaunch(storage, userId);
    next.hidden = !allowed;
    // A confirmed barcode already has a catalog entry. Normal continuation
    // must not request another save or overwrite its single-package size.
    const alreadySaved = answer.state === 'local';
    rememberText.textContent = tr(alreadySaved ? 'rememberUpdate' : 'remember');
    rememberLabel.hidden = !allowed || alreadySaved;
    hint.hidden = !allowed || alreadySaved;
    updateCatalog.hidden = !allowed || !alreadySaved;
    retry.hidden = answer.state !== 'unavailable';
    next.textContent = tr(answer.state === 'unavailable' ? 'manualContinue' : 'continue');
    if (launch && !allowed) status.textContent = tr('expired');
  }

  cameraButton.addEventListener('click', () => {
    if (['loading', 'active'].includes(cameraState)) camera.stop();
    else {
      lookupController?.abort();
      ++sequence;
      search.disabled = false;
      reset();
      void camera.start();
    }
  }, { signal });
  torchButton.addEventListener('click', () => void camera.toggleTorch(), { signal });
  input.addEventListener('focus', () => {
    if (['loading', 'active'].includes(cameraState)) camera.stop();
  }, { signal });
  form.addEventListener('submit', (event) => { event.preventDefault(); void find(); }, { signal });
  input.addEventListener('input', () => {
    lookupController?.abort();
    ++sequence;
    search.disabled = false;
    reset();
  }, { signal });
  retry.addEventListener('click', () => void find(), { signal });
  updateCatalog.addEventListener('click', () => {
    if (!result || result.source !== 'local' || next.hidden || next.disabled) return;
    updateCatalog.hidden = true;
    rememberLabel.hidden = false;
    hint.hidden = false;
    // The explicit action opts in, but the checkbox can still be cleared
    // before native Pantry confirms the single-package fields.
    remember.checked = true;
    remember.focus();
  }, { signal });
  next.addEventListener('click', () => {
    if (next.disabled || !result) return;
    next.disabled = true;
    if (!submitResult(storage, userId, { ...result, remember: remember.checked })) {
      status.textContent = tr('expired');
      return;
    }
    leavingWithResult = true;
    camera.stop();
    window.yuvomi.navigate('/pantry');
  }, { signal });
  back.addEventListener('click', () => {
    if (storage) cancelLaunch(storage);
    camera.stop();
    window.yuvomi.navigate('/pantry');
  }, { signal });
  signal.addEventListener('abort', () => {
    lookupController?.abort();
    if (storage && launch && !leavingWithResult) cancelLaunch(storage);
  }, { once: true });
  // Backgrounding or locking the phone releases the camera immediately.
  document.addEventListener('visibilitychange', () => { if (document.hidden) camera.stop(); }, { signal });
  // Phones and touch-only tablets open the camera directly. Browsers can
  // still require a permission prompt or a manual tap; desktop stays manual.
  if (!document.hidden && (navigator.userAgentData?.mobile === true ||
      window.matchMedia?.('(pointer: coarse) and (hover: none)').matches)) {
    void camera.start();
  }
}
