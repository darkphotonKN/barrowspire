import { describe, expect, it, vi } from "vitest";
import { RING, SLOT_MAX, rotateBuffers, type BufferWrapper, type VaoWrapper, type Wrappers } from "./freshBuffers";

vi.mock("phaser", () => ({}));
// Phaser's own wrappers, so an upgrade that moves what the rotation leans on fails here
const load = async (name: string) =>
  ((await import(/* @vite-ignore */ `../../node_modules/phaser/src/renderer/webgl/wrappers/${name}.js`)) as { default: unknown }).default;
const WebGLBufferWrapper = (await load("WebGLBufferWrapper")) as { new (...a: unknown[]): BufferWrapper; prototype: BufferWrapper };
const WebGLVAOWrapper = (await load("WebGLVAOWrapper")) as { new (...a: unknown[]): VaoWrapper & { bind(): void }; prototype: VaoWrapper };
const WebGLGlobalWrapper = (await load("WebGLGlobalWrapper")) as Wrappers["WebGLGlobalWrapper"];
rotateBuffers({ WebGLBufferWrapper, WebGLVAOWrapper, WebGLGlobalWrapper });

interface FakeVao { attrib?: FakeBuffer; index?: FakeBuffer | null }
interface FakeBuffer { data: Uint8Array; deleted?: boolean }

/** A GL that keeps what is bound, what each buffer holds and what each array object points at. */
function stage() {
  const V = 0x8892, I = 0x8893;
  let array: FakeBuffer | null = null, vao: FakeVao = {};
  const none = vao;
  const buffers: FakeBuffer[] = [];
  const gl = {
    ARRAY_BUFFER: V, ELEMENT_ARRAY_BUFFER: I,
    createBuffer: () => (buffers.push({ data: new Uint8Array() }), buffers.at(-1)),
    deleteBuffer: (b: FakeBuffer) => void (b.deleted = true),
    bindBuffer: (t: number, b: FakeBuffer | null) => void (t === V ? (array = b) : (vao.index = b)),
    bufferData: (t: number, d: number | ArrayBuffer) => void ((t === V ? array : vao.index)!.data = new Uint8Array(d as ArrayBuffer)),
    bufferSubData(t: number, at: number, d: Uint8Array) {
      const b = (t === V ? array : vao.index)!;
      if (at + d.byteLength > b.data.length) throw new Error("INVALID_VALUE");
      b.data.set(new Uint8Array(d.buffer ?? d, d.byteOffset ?? 0, d.byteLength), at);
    },
    createVertexArray: () => ({}),
    deleteVertexArray: () => {},
    bindVertexArray: (o: FakeVao | null) => void (vao = o ?? none),
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => void (vao.attrib = array!),
    vertexAttribDivisor: () => {},
  };
  const state = { vao: null as unknown, bindings: { arrayBuffer: null as unknown, elementArrayBuffer: null as unknown } };
  const glWrapper = Object.assign(Object.create(WebGLGlobalWrapper.prototype as object), { state, renderer: { gl } });
  const renderer = { gl, glWrapper };
  const program = { glAttributes: [{ location: 0 }], glAttributeNames: new Map([["p", 0]]) };
  const buffer = (type: number, size = 1024) => new WebGLBufferWrapper(renderer, new ArrayBuffer(size), type, 0x88e8);
  const object = (vertex: BufferWrapper, index: BufferWrapper) =>
    new WebGLVAOWrapper(renderer, program, index, [{ buffer: vertex, layout: { stride: 4, layout: [{ name: "p", size: 1, type: 0, offset: 0 }] } }]);
  /** One shape batch as Phaser draws it: `value` written to both buffers, what the draw would read. */
  const batch = (o: ReturnType<typeof object>, vertex: BufferWrapper, index: BufferWrapper | undefined, value: number, bytes = 8) => {
    vertex.viewU8!.fill(value);
    vertex.update(bytes);
    o.bind();
    if (index) { index.viewU8!.fill(value); index.update(bytes); }
    return { from: vao.attrib!, vertices: vao.attrib!.data[0], indices: vao.index!.data[0] };
  };
  return { V, I, buffer, object, batch, buffers };
}

describe("rotateBuffers, on Phaser's own wrappers", () => {
  it("should have every batch read what was just written, over many turns of the ring", () => {
    const { V, I, buffer, object, batch } = stage();
    const [v, i] = [buffer(V), buffer(I)];
    const o = object(v, i);
    for (let n = 1; n <= RING * 3; n++) expect(batch(o, v, i, n % 251)).toMatchObject({ vertices: n % 251, indices: n % 251 });
  });

  it("should never write the buffer the last batch reads", () => {
    const { V, I, buffer, object, batch } = stage();
    const [v, i] = [buffer(V), buffer(I)];
    const o = object(v, i);
    const read = Array.from({ length: RING - 1 }, () => batch(o, v, i, 1).from);
    expect(new Set(read).size).toBe(RING - 1);
  });

  it("should keep a fixed index buffer on every slot, and two kinds of batch apart", () => {
    const { V, I, buffer, object, batch } = stage();
    const [quads, fixed, shapes, i] = [buffer(V), buffer(I), buffer(V), buffer(I)];
    fixed.viewU8!.fill(77);
    fixed.update();
    const [quad, shape] = [object(quads, fixed), object(shapes, i)];
    fixed.bind();
    fixed.update();
    for (let n = 1; n < RING * 2; n++) {
      expect(batch(quad, quads, undefined, n)).toMatchObject({ vertices: n });
      expect(batch(shape, shapes, i, n + 1)).toMatchObject({ vertices: n + 1, indices: n + 1 });
    }
  });

  it("should write a big batch to Phaser's own full-size buffer", () => {
    const { V, I, buffer, object, batch, buffers } = stage();
    const [v, i] = [buffer(V, SLOT_MAX * 2), buffer(I)];
    const own = v.webGLBuffer;
    const o = object(v, i);
    batch(o, v, i, 3);
    v.viewU8!.fill(9);
    v.update(SLOT_MAX + 4);
    expect(v.webGLBuffer).toBe(own);
    expect(batch(o, v, i, 4)).toMatchObject({ vertices: 4 });
    expect(Math.max(...buffers.filter((b) => (b as unknown) !== own).map((b) => b.data.length))).toBeLessThanOrEqual(SLOT_MAX);
  });

  // a field's ground came out black: its shader was ready only once other batches had turned the ring
  it("should read a big batch through an array object made after the ring has turned", () => {
    const { V, I, buffer, object, batch } = stage();
    const [v, i] = [buffer(V, SLOT_MAX * 2), buffer(I)];
    const first = object(v, i);
    for (let n = 1; n < 4; n++) batch(first, v, i, n);
    const late = object(v, i);
    expect(batch(late, v, i, 9)).toMatchObject({ vertices: 9 });
    v.viewU8!.fill(200);
    v.update(SLOT_MAX + 4);
    expect(batch(late, v, undefined, 200, SLOT_MAX + 4)).toMatchObject({ vertices: 200 });
  });

  it("should start over after a lost context, and let its buffers go when destroyed", () => {
    const { V, I, buffer, object, batch, buffers } = stage();
    const [v, i] = [buffer(V), buffer(I)];
    const o = object(v, i);
    for (let n = 0; n < 5; n++) batch(o, v, i, n);
    v.createResource(); i.createResource(); o.createResource();
    expect(batch(o, v, i, 42)).toMatchObject({ vertices: 42, indices: 42 });
    const before = buffers.length;
    const extra = buffer(V);
    const eo = object(extra, i);
    for (let n = 0; n < 5; n++) batch(eo, extra, i, n);
    const mine = buffers.slice(before).filter((b) => b.data.length === 8);
    extra.destroy();
    expect(mine.filter((b) => b.deleted).length).toBeGreaterThanOrEqual(4);
  });
});
