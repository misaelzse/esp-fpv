// Browser downloads are created only from the local video canvas, without audio.
function download(blob, extension, source) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'esp-fpv-' + source + '-' + new Date().toISOString().replace(/[.:]/g, '-') + '.' + extension;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// C5 analog formats can carry non-square pixels (such as 160x240 or 240x240).
// Scale up only the shorter axis to 4:3 so exports match the viewfinder without losing lines.
export function exportSize(width, height, source = 'usb') {
  if (!width || !height || source === 'camera') return {width, height};
  const fourByThreeWidth = Math.round(height * 4 / 3);
  if (Math.abs(width - fourByThreeWidth) <= 1) return {width, height};
  if (fourByThreeWidth >= width) return {width: fourByThreeWidth, height};
  return {width, height: Math.round(width * 3 / 4)};
}

function createExportCanvas(sourceCanvas, source) {
  const {width, height} = exportSize(sourceCanvas.width, sourceCanvas.height, source);
  if (width === sourceCanvas.width && height === sourceCanvas.height) {
    return {target: sourceCanvas, copy: null};
  }
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  const ctx = target.getContext('2d', {alpha: false});
  ctx.imageSmoothingEnabled = true;
  return {
    target,
    copy: () => ctx.drawImage(sourceCanvas, 0, 0, width, height),
  };
}

export class Capture {
  constructor(canvas, onChange, onError) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.onError = onError;
    this.supported = Boolean(window.MediaRecorder && canvas.captureStream);
    this.recording = null;
  }

  photo(source) {
    const {target, copy} = createExportCanvas(this.canvas, source);
    if (copy) copy();
    target.toBlob(blob => {
      if (blob) download(blob, 'png', source);
      else this.onError();
    }, 'image/png');
  }

  start(source) {
    if (!this.supported || this.recording) return;
    let stream, pump;
    try {
      const fps = source === 'camera' ? 30 : 12;
      const {target, copy} = createExportCanvas(this.canvas, source);
      if (copy) {
        copy();
        pump = setInterval(copy, Math.round(1000 / fps));
      }
      stream = target.captureStream(fps);
      const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? {mimeType} : {});
      const pieces = [];
      let size = 0;
      const started = performance.now();
      const finish = failed => {
        if (this.recording !== recorder) return;
        clearTimeout(this.timer);
        if (pump) clearInterval(pump);
        stream.getTracks().forEach(track => track.stop());
        this.recording = null;
        this.onChange();
        if (!size || failed) return this.onError();
        const type = pieces[0].type || recorder.mimeType;
        download(new Blob(pieces, {type}), type.startsWith('video/mp4') ? 'mp4' : 'webm', source);
      };
      recorder.ondataavailable = ({data}) => {
        if (data.size) {
          pieces.push(data);
          size += data.size;
          if (size >= 64 * 1024 * 1024 && recorder.state === 'recording') recorder.stop();
        }
      };
      recorder.onerror = () => finish(true);
      recorder.onstop = () => finish(false);
      recorder.start(1000);
      this.recording = recorder;
      this.started = started;
      this.timer = setTimeout(() => this.stop(), 5 * 60 * 1000);
      this.onChange();
    } catch {
      if (pump) clearInterval(pump);
      stream?.getTracks().forEach(track => track.stop());
      this.onError();
    }
  }

  stop() {
    if (this.recording?.state === 'recording') this.recording.stop();
  }
}
