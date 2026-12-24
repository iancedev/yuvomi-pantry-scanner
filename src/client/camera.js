import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, ChecksumException, FormatException, NotFoundException } from '@zxing/library';
import { normalizeBarcode } from '../shared/barcode.js';

const stopTracks = (stream) => stream?.getTracks().forEach((track) => track.stop());
const quietStop = (controls) => {
  // ZXing's torch-capable stream wrapper returns an async stop(): after
  // releasing the track it can reject while trying to switch the torch off.
  try { Promise.resolve(controls?.stop()).catch(() => {}); } catch { /* release tracks separately */ }
};
const torchTrack = (stream) => {
  try {
    return stream?.getVideoTracks?.().find((track) => {
      const torch = track.getCapabilities?.()?.torch;
      return typeof track.applyConstraints === 'function' && (torch === true || Array.isArray(torch) && torch.includes(true));
    });
  } catch { return undefined; }
};

/** One camera operation at a time; stop also invalidates a pending permission request. */
export function createCamera({ video, onCode, onState, onTorch = () => {}, signal,
  mediaDevices = globalThis.navigator?.mediaDevices,
  createReader = () => {
    const reader = new BrowserMultiFormatReader();
    reader.possibleFormats = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A];
    return reader;
  } } ) {
  let operation;
  let starting = false;

  function stopDecoder(op, controls = op?.frameControls ?? op?.controls) {
    if (!op || !controls || op.decoderStopped) return;
    op.decoderStopped = true;
    quietStop(controls);
  }

  function stop() {
    const op = operation;
    operation = undefined;
    stopDecoder(op);
    stopTracks(op?.stream);
    video.srcObject = null;
    if (!signal.aborted) {
      onTorch({ supported: false, enabled: false, busy: false });
      onState('idle');
    }
  }

  async function start() {
    if (starting || operation || signal.aborted) return;
    if (!mediaDevices?.getUserMedia) { onState('error'); return; }
    starting = true;
    const op = { enabled: false, busy: false };
    operation = op;
    onState('loading');
    const current = () => operation === op && !signal.aborted;
    try {
      const acquired = await mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
      if (!current()) { stopTracks(acquired); return; }
      op.stream = acquired;
      op.torch = torchTrack(acquired);
      const reader = createReader();
      op.controls = await reader.decodeFromStream(acquired, video, (result, error, frameControls) => {
        if (!current()) return;
        // The raw scan controls do not attempt an async torch change after
        // releasing the stream. Prefer them to the decodeFromStream wrapper.
        if (frameControls) op.frameControls = frameControls;
        if (!result) {
          if (error && !(error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException)) {
            stop();
            onState('error');
          }
          return;
        }
        const barcode = normalizeBarcode(result.getText());
        if (!barcode) return;
        stop();
        onCode(barcode);
      });
      if (!current()) { stopDecoder(op); return; }
      onState('active');
      onTorch({ supported: !!op.torch, enabled: false, busy: false });
    } catch {
      if (current()) {
        stop();
        onState('error');
      }
    } finally {
      starting = false;
    }
  }

  async function toggleTorch() {
    const op = operation;
    if (!op?.torch || op.busy || signal.aborted) return;
    const emit = (error = false) => onTorch({ supported: true, enabled: op.enabled, busy: op.busy, error });
    op.busy = true;
    emit();
    let error = false;
    try {
      const enabled = !op.enabled;
      await op.torch.applyConstraints({ advanced: [{ torch: enabled }] });
      if (operation !== op || signal.aborted) return;
      const actual = op.torch.getSettings?.()?.torch;
      if (typeof actual === 'boolean' && actual !== enabled) {
        op.enabled = actual;
        error = true;
      } else op.enabled = enabled;
    } catch {
      error = true;
    } finally {
      op.busy = false;
      if (operation === op && !signal.aborted) emit(error);
    }
  }

  signal.addEventListener('abort', stop, { once: true });
  return { start, stop, toggleTorch };
}
