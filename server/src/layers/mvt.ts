// Minimal Mapbox Vector Tile (protobuf) reader: point features and their
// properties only, which is all the Open Waters vessel tiles contain. Spec:
// https://github.com/mapbox/vector-tile-spec/tree/master/2.1

export interface MvtPoint {
  lat: number;
  lon: number;
  props: Record<string, string | number | boolean>;
}

class Reader {
  pos = 0;
  constructor(readonly buf: Uint8Array) {}
  varint(): number {
    let result = 0;
    let mul = 1;
    for (;;) {
      if (this.pos >= this.buf.length) throw new Error('mvt: truncated varint');
      const b = this.buf[this.pos++];
      result += (b & 0x7f) * mul;
      if (b < 0x80) return result;
      mul *= 128;
    }
  }
  /** Calls fn(field, wire, end) for each field up to `end`; fn must leave pos at `end` for length-delimited fields. */
  fields(end: number, fn: (field: number, wire: number, value: number) => void): void {
    while (this.pos < end) {
      const tag = this.varint();
      const field = Math.floor(tag / 8);
      const wire = tag & 7;
      if (wire === 0) fn(field, wire, this.varint());
      else if (wire === 2) {
        const len = this.varint();
        const stop = this.pos + len;
        fn(field, wire, stop);
        this.pos = stop;
      } else if (wire === 5) {
        fn(field, wire, this.pos);
        this.pos += 4;
      } else if (wire === 1) {
        fn(field, wire, this.pos);
        this.pos += 8;
      } else throw new Error(`mvt: unsupported wire type ${wire}`);
    }
  }
  str(end: number): string {
    return Buffer.from(this.buf.buffer, this.buf.byteOffset + this.pos, end - this.pos).toString('utf8');
  }
}

const zigzag = (n: number) => (n % 2 === 1 ? -(n + 1) / 2 : n / 2);

/** Decodes the point features of tile z/x/y into lon/lat (first point of each feature). */
export function decodePoints(bytes: Uint8Array, z: number, x: number, y: number): MvtPoint[] {
  const r = new Reader(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: MvtPoint[] = [];
  const n = 2 ** z;
  r.fields(bytes.length, (f, w, end) => {
    if (f !== 3 || w !== 2) return; // layer
    const keys: string[] = [];
    const values: (string | number | boolean)[] = [];
    const feats: { tags: number[]; geom: number[] }[] = [];
    let extent = 4096;
    r.fields(end, (f2, w2, v2) => {
      if (f2 === 3 && w2 === 2) keys.push(r.str(v2));
      else if (f2 === 5 && w2 === 0) extent = v2;
      else if (f2 === 4 && w2 === 2) {
        let val: string | number | boolean = '';
        r.fields(v2, (f3, w3, v3) => {
          if (f3 === 1 && w3 === 2) val = r.str(v3);
          else if (f3 === 2 && w3 === 5) val = view.getFloat32(v3, true);
          else if (f3 === 3 && w3 === 1) val = view.getFloat64(v3, true);
          else if ((f3 === 4 || f3 === 5) && w3 === 0) val = v3;
          else if (f3 === 6 && w3 === 0) val = zigzag(v3);
          else if (f3 === 7 && w3 === 0) val = v3 !== 0;
        });
        values.push(val);
      } else if (f2 === 2 && w2 === 2) {
        const feat = { tags: [] as number[], geom: [] as number[] };
        r.fields(v2, (f3, w3, v3) => {
          if (w3 !== 2) return;
          const arr = f3 === 2 ? feat.tags : f3 === 4 ? feat.geom : null;
          if (!arr) return;
          while (r.pos < v3) arr.push(r.varint());
        });
        feats.push(feat);
      }
    });
    for (const ft of feats) {
      // Geometry: MoveTo(1) command, then zigzag dx, dy.
      if (ft.geom.length < 3 || (ft.geom[0] & 7) !== 1) continue;
      const px = zigzag(ft.geom[1]) / extent;
      const py = zigzag(ft.geom[2]) / extent;
      const lon = ((x + px) / n) * 360 - 180;
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py)) / n))) * 180) / Math.PI;
      const props: Record<string, string | number | boolean> = {};
      for (let i = 0; i + 1 < ft.tags.length; i += 2) {
        const k = keys[ft.tags[i]];
        if (k !== undefined) props[k] = values[ft.tags[i + 1]];
      }
      out.push({ lat, lon, props });
    }
  });
  return out;
}
