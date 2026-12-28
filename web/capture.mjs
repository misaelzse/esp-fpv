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

export class Capture {
  constructor(canvas, onChange, onError) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.onError = onError;
    this.supported = Boolean(window.MediaRecorder && canvas.captureStream);
    this.recording = null;
  }

  photo(source) {
    this.canvas.toBlob(blob => {
      if (blob) download(blob, 'png', source);
      else this.onError();
    }, 'image/png');
  }

  start(source) {
    if (!this.supported || this.recording) return;
    let stream;
    try {
      stream = this.canvas.captureStream(source === 'camera' ? 30 : 12);
      const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? {mimeType} : {});
      const pieces = [];
      let size = 0;
      const started = performance.now();
      const finish = failed => {
        if (this.recording !== recorder) return;
        clearTimeout(this.timer);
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
      stream?.getTracks().forEach(track => track.stop());
      this.onError();
    }
  }

  stop() {
    if (this.recording?.state === 'recording') this.recording.stop();
  }
}
