// phonemizer unpacks eSpeak NG's data with for await over a ReadableStream,
// which Safari supports only from version 27. Imported before anything else in
// the worker, so that it is in place when phonemizer loads.
if (!(Symbol.asyncIterator in ReadableStream.prototype)) {
  Object.defineProperty(ReadableStream.prototype, Symbol.asyncIterator, {
    configurable: true,
    writable: true,
    value: async function* (this: ReadableStream<unknown>) {
      const reader = this.getReader()
      try {
        for (;;) {
          // oxlint-disable-next-line no-await-in-loop -- A stream is read in order.
          const { done, value } = await reader.read()
          if (done) {
            return
          }
          yield value
        }
      } finally {
        reader.releaseLock()
      }
    },
  })
}
