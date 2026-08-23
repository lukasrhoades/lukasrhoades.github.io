// JS library for the vin browser build: async stdin byte provider.
// `__async: true` wraps this import in Asyncify so, when the queue is empty,
// the wasm callstack suspends until the embedder calls Module.vinWake().
// The byte is delivered via the function RETURN VALUE (handleSleepReturn),
// not by writing caller memory — safe across rewind boundaries.
//
// IMPORTANT: during a REWIND replay (Asyncify.State.Rewinding) the import
// MUST go through handleSleep even when data is already queued — a plain
// synchronous return there breaks the rewind protocol and traps.
addToLibrary({
  vin_read_stdin__async: true,
  vin_read_stdin: function (fd, bufPtr, count) {
    var q = Module.vinInput;
    if ((q && q.length) && Asyncify.state === Asyncify.State.Normal) {
      return q.shift();
    }
    return Asyncify.handleSleep(function (wake) {
      // Defer one tick so wake never runs with compiled code on the stack.
      Module.vinWake = function () {
        Module.vinWake = null;
        var b = Module.vinInput.length ? Module.vinInput.shift() : 0;
        setTimeout(function () { wake(b); }, 0);
      };
    });
  },
});
