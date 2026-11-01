/**
 * Reader for .tmesh, the compact mesh format scripts/blend_to_tmesh.py bakes BlendSwap scenes into:
 * "TMSH", u32 version, u32 vertexCount, u32 indexCount, f32×6 bbox, i16×3 quantised positions,
 * u8×3 sRGB colours, then u16 or u32 indices — each section padded to 4 bytes.
 */
export interface TMesh {
  positions: Float32Array;
  /** sRGB, 0–255. */
  colors: Uint8Array;
  index: Uint16Array | Uint32Array;
  min: [number, number, number];
  max: [number, number, number];
}

const pad4 = (n: number) => (n + 3) & ~3;

export function parseTMesh(buffer: ArrayBuffer): TMesh {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'TMSH' || view.getUint32(4, true) !== 1) throw new Error('not a TIDAL mesh');
  const vertexCount = view.getUint32(8, true);
  const indexCount = view.getUint32(12, true);
  const box = new Float32Array(buffer.slice(16, 40));
  const min: [number, number, number] = [box[0], box[1], box[2]];
  const max: [number, number, number] = [box[3], box[4], box[5]];

  let offset = 40;
  const q = new Int16Array(buffer.slice(offset, offset + vertexCount * 6));
  offset = pad4(offset + vertexCount * 6);
  const colors = new Uint8Array(buffer.slice(offset, offset + vertexCount * 3));
  offset = pad4(offset + vertexCount * 3);
  const index =
    vertexCount <= 65535 ? new Uint16Array(buffer.slice(offset, offset + indexCount * 2)) : new Uint32Array(buffer.slice(offset, offset + indexCount * 4));

  const positions = new Float32Array(vertexCount * 3);
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3;
    positions[i] = min[axis] + ((q[i] + 32768) / 65535) * (max[axis] - min[axis]);
  }
  return { positions, colors, index, min, max };
}
