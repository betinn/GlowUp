/**
 * Writes the print size into a JPEG: the density of the JFIF header, in dots per inch. Browsers encode a JPEG with
 * no unit, so a print shop would read 72 or 96 dpi and print a 3x4 several centimeters wide.
 */

/** Bytes of a JFIF APP0 segment with `dpi` in both directions. */
function jfif(dpi: number): Uint8Array {
  return new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, dpi >> 8, dpi & 0xff, dpi >> 8, dpi & 0xff, 0x00, 0x00]);
}

/**
 * The same JPEG with its density set to `dpi`. A JFIF header right after the start gets the new density; a file
 * with none gets one. Anything that is not a JPEG comes back as it was.
 */
export function withDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const isJfif = bytes[2] === 0xff && bytes[3] === 0xe0 && bytes.length > 18 && String.fromCharCode(...bytes.subarray(6, 11)) === 'JFIF\0';
  if (isJfif) {
    const out = bytes.slice();
    out[13] = 1;
    out[14] = dpi >> 8;
    out[15] = dpi & 0xff;
    out[16] = dpi >> 8;
    out[17] = dpi & 0xff;
    return out;
  }
  const head = jfif(dpi);
  const out = new Uint8Array(bytes.length + head.length);
  out.set(bytes.subarray(0, 2), 0);
  out.set(head, 2);
  out.set(bytes.subarray(2), 2 + head.length);
  return out;
}

/** Reads the density of a JPEG: dots per inch, or null when it has no JFIF header in inches. */
export function readDpi(bytes: Uint8Array): number | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff || bytes[3] !== 0xe0 || bytes[13] !== 1) return null;
  return (bytes[14] << 8) | bytes[15];
}
