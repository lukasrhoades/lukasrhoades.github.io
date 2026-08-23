/* Link-time override of read(2) for the browser build of vin.
 *
 * vin blocks in read(STDIN_FILENO, &c, 1); the browser can't block, so this
 * shim routes fd-0 reads through the Asyncify-aware import vin_read_stdin
 * and writes the returned byte into the caller's buffer. Non-stdin fds are
 * unused by vin -> EIO. Compiled only for wasm (build-wasm.sh); the native
 * build never sees it, so vin.c stays untouched.
 */
#include <sys/types.h>
#include <errno.h>

__attribute__((import_name("vin_read_stdin")))
extern int vin_read_stdin(int fd, void *buf, int count);

int read(int fd, void *buf, int count) {
  if (fd == 0 && count > 0) {
    /* The import returns the BYTE VALUE (not a count) and does not write
     * caller memory across rewind boundaries — so stash the byte in the
     * buffer here and report a count of 1, which is what read(2) promises. */
    int c = vin_read_stdin(fd, buf, count);
    if (c < 0) {
      errno = EIO;
      return -1;
    }
    ((unsigned char *)buf)[0] = (unsigned char)c;
    return 1;
  }
  errno = EIO;
  return -1;
}
