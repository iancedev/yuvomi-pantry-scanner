import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat } from '@zxing/library';
import { normalizeBarcode } from '../shared/barcode.js';

const stopTracks = (stream) => stream?.getTracks().forEach((track) => track.stop());

/** One camera operation at a time; stop also invalidates a pending permission request. */
export function createCamera({ video, onCode, onState, signal, mediaDevices = globalThis.navigator?.mediaDevices,
  createReader = () => {
    const reader = new BrowserMultiFormatReader();
    reader.possibleFormats = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A];
    return reader;
  } } ) {
  let stream;
  let controls;
  let generation = 0;
  let starting = false;

  function stop() {
    generation++;
    const active = controls;
    controls = undefined;
    try { active?.stop(); } catch { /* stop tracks independently below */ }
    stopTracks(stream);
    stream = undefined;
    video.srcObject = null;
    if (!signal.aborted) onState('idle');
  }

  async function start() {
    if (starting || stream || signal.aborted) return;
    if (!mediaDevices?.getUserMedia) { onState('error'); return; }
    starting = true;
    const token = ++generation;
    onState('loading');
    const current = () => generation === token && !signal.aborted;
    try {
      const acquired = await mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
      if (!current()) { stopTracks(acquired); return; }
      stream = acquired;
      const reader = createReader();
      controls = await reader.decodeFromStream(stream, video, (result, _error, frameControls) => {
        if (!current() || !result) return;
        const barcode = normalizeBarcode(result.getText());
        if (!barcode) return;
        // First valid frame wins, including callbacks arriving before controls resolves.
        try { frameControls?.stop(); } catch { /* explicit cleanup follows */ }
        stop();
        onCode(barcode);
      });
      if (!current()) { controls?.stop(); controls = undefined; return; }
      onState('active');
    } catch {
      if (current()) {
        stop();
        onState('error');
      }
    } finally {
      starting = false;
    }
  }

  signal.addEventListener('abort', stop, { once: true });
  return { start, stop };
}
