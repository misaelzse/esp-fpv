// Reads a serial port across the errors that leave it open: Web Serial ends the stream and offers a new one.
// It stands in for a reader of the port, with read(), cancel() and releaseLock().
const PASSING = new Set(['BreakError', 'BufferOverrunError', 'FramingError', 'ParityError']);
const MOST_IN_A_ROW = 20;

export class PortReader {
  // With `bytes`, one buffer of that size is used again and again where the browser allows it.
  constructor(port, bytes = 0) {
    this.port = port;
    this.bytes = bytes;
    this.cuts = 0;                    // Data may be missing after each one, so a line that was begun does not count.
    this.inARow = 0;
    this.take();
  }

  take() {
    this.slab = null;
    if (this.bytes) {
      try {
        this.reader = this.port.readable.getReader({mode: 'byob'});
        this.slab = new ArrayBuffer(this.bytes);
        return;
      } catch (error) {
        if (error.name !== 'TypeError') throw error;
      }
    }
    this.reader = this.port.readable.getReader();
  }

  async read() {
    for (;;) {
      try {
        const result = this.slab ? await this.reader.read(new Uint8Array(this.slab)) : await this.reader.read();
        if (this.slab && result.value) this.slab = result.value.buffer;
        this.inARow = 0;
        return result;
      } catch (error) {
        if (this.ended || !PASSING.has(error?.name) || ++this.inARow > MOST_IN_A_ROW) throw error;
        this.reader.releaseLock();
        if (!this.port.readable) throw error;
        this.take();
        this.cuts++;
      }
    }
  }

  cancel() {
    this.ended = true;
    return this.reader.cancel();
  }

  releaseLock() {
    this.ended = true;
    this.reader.releaseLock();
  }
}
