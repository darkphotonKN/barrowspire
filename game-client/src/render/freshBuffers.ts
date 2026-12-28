/**
 * A GL buffer of its own for each batch (measured with `tools/perf/frameCost.mjs`, 2026-12-28: a run's
 * frame went from 8.4 ms to 2.0 on an M3 Max, the same frame drawn).
 *
 * Phaser 4 keeps one vertex buffer per kind of batch, and a shape batch's one index buffer, and rewrites
 * each from its start for every batch, dozens of times a frame, while the GPU still has the last batch in
 * it to draw. The browser must keep the two apart, at a cost per rewrite that has nothing to do with its
 * size or the px drawn, and the HUD's shapes, words and icons change batch at every turn.
 *
 * So each buffer rotates through a ring of GL buffers, the next one for each write, and each vertex array
 * object keeps one GL object per slot, pointing at that slot's buffer. It patches Phaser's own wrappers,
 * so read them again when Phaser is upgraded (written against 4.2.1).
 */

/** GL buffers a buffer rotates through: a few frames' writes. The first is Phaser's own, at full size. */
export const RING = 64;
/** A write over this many bytes (a ground being painted) goes to Phaser's own buffer, so no slot grows past it. */
export const SLOT_MAX = 256 * 1024;

interface Slot {
  buffer: WebGLBuffer;
  capacity: number;
}

/** What of Phaser's `WebGLBufferWrapper` the rotation reads and swaps. */
export interface BufferWrapper {
  renderer: { gl: WebGL2RenderingContext };
  webGLBuffer: WebGLBuffer | null;
  viewU8: Uint8Array | null;
  bufferType: number;
  bufferUsage: number;
  bind(unbind?: boolean): void;
  update(bytes?: number, offset?: number): void;
  createResource(): void;
  resize(bytes: number): void;
  destroy(): void;
}

/** What of Phaser's `WebGLVAOWrapper` it reads and swaps. */
export interface VaoWrapper {
  renderer: { gl: WebGL2RenderingContext } | null;
  vertexArrayObject: WebGLVertexArrayObject | null;
  attributeBufferLayouts: { buffer: BufferWrapper }[] | null;
  createResource(): void;
  destroy(): void;
}

/** What of Phaser's `WebGLGlobalWrapper` binds a vertex array object. */
export interface GlobalWrapper {
  updateVAO(state: { vao?: VaoWrapper | null }, force?: boolean): void;
  updateBindings(state: { bindings: { arrayBuffer: null; elementArrayBuffer: null } }): void;
}

export interface Wrappers {
  WebGLBufferWrapper: { prototype: BufferWrapper };
  WebGLVAOWrapper: { prototype: VaoWrapper };
  WebGLGlobalWrapper: { prototype: GlobalWrapper };
}

const rings = new WeakMap<BufferWrapper, { slots: Slot[]; at: number }>();
const objects = new WeakMap<VaoWrapper, Map<WebGLBuffer, WebGLVertexArrayObject>>();
const patched = new WeakSet<object>();
/** The object being set up, which Phaser binds as it is while it does. */
let settingUp: VaoWrapper | undefined;

/** Installs the rotation on Phaser's wrapper classes, once however often it is called. */
export function rotateBuffers({ WebGLBufferWrapper, WebGLVAOWrapper, WebGLGlobalWrapper }: Wrappers): void {
  const buffers = WebGLBufferWrapper.prototype;
  if (patched.has(buffers)) return;
  patched.add(buffers);

  const { update } = buffers;
  buffers.update = function (this: BufferWrapper, bytes, offset) {
    const { gl } = this.renderer;
    // a whole write is a buffer's first (a quad batch's indices, written once); one past the start keeps
    // what is before it
    if (!this.viewU8 || !bytes || offset) return update.call(this, bytes, offset);
    let ring = rings.get(this);
    if (!ring) rings.set(this, (ring = { slots: [{ buffer: this.webGLBuffer!, capacity: this.viewU8.byteLength }], at: 0 }));
    const big = bytes > SLOT_MAX;
    if (!big) ring.at = (ring.at % (RING - 1)) + 1;
    const slot = (ring.slots[big ? 0 : ring.at] ??= { buffer: gl.createBuffer()!, capacity: 0 });
    // Phaser's record of what is bound is by wrapper, so it stays true as the wrapper's buffer changes.
    // An index buffer is written with its vertex array object bound, which then points at the new one.
    this.bind();
    this.webGLBuffer = slot.buffer;
    gl.bindBuffer(this.bufferType, slot.buffer);
    if (slot.capacity < bytes) {
      slot.capacity = 2 ** Math.ceil(Math.log2(bytes));
      gl.bufferData(this.bufferType, slot.capacity, this.bufferUsage);
    }
    gl.bufferSubData(this.bufferType, 0, this.viewU8.subarray(0, bytes));
  };

  const { updateVAO } = WebGLGlobalWrapper.prototype;
  WebGLGlobalWrapper.prototype.updateVAO = function (this: GlobalWrapper, state, force) {
    const vao = state.vao;
    // rotated by its first buffer: every batch Phaser rewrites has one
    const buffer = vao?.attributeBufferLayouts?.[0]?.buffer;
    // the wrapper is the same one, so only `force` binds the object just made for it
    if (vao && vao === settingUp) return updateVAO.call(this, state, true);
    if (!vao || !vao.vertexArrayObject || !buffer || !rings.has(buffer)) return updateVAO.call(this, state, force);
    const made = objects.get(vao);
    if (!made) return updateVAO.call(this, state, force);
    const current = buffer.webGLBuffer!;
    let object = made.get(current);
    if (!object) {
      // Phaser's own set-up, against the buffer as it now is. Nothing bound first, its record included
      // (the array object before the buffers, whose index binding is its own), or it skips a bind it
      // thinks made
      updateVAO.call(this, { vao: null }, true);
      this.updateBindings({ bindings: { arrayBuffer: null, elementArrayBuffer: null } });
      settingUp = vao;
      try {
        vao.createResource();
      } finally {
        settingUp = undefined;
      }
      made.set(current, (object = vao.vertexArrayObject!));
      force = true;
    }
    if (vao.vertexArrayObject !== object) {
      vao.vertexArrayObject = object;
      force = true;
    }
    updateVAO.call(this, state, force);
  };

  /** Lets go of a buffer's ring, but for the GL buffer it is on. */
  const dropRing = (buffer: BufferWrapper) => {
    for (const slot of rings.get(buffer)?.slots ?? [])
      if (slot && slot.buffer !== buffer.webGLBuffer) buffer.renderer.gl.deleteBuffer(slot.buffer);
    rings.delete(buffer);
  };
  const { createResource, resize, destroy } = buffers;
  // made again after a lost context, which took every GL buffer with it
  buffers.createResource = function (this: BufferWrapper) {
    rings.delete(this);
    createResource.call(this);
  };
  buffers.resize = function (this: BufferWrapper, bytes) {
    dropRing(this);
    resize.call(this, bytes);
  };
  buffers.destroy = function (this: BufferWrapper) {
    dropRing(this);
    destroy.call(this);
  };

  const vaos = WebGLVAOWrapper.prototype;
  const { createResource: createObject, destroy: destroyObject } = vaos;
  vaos.createResource = function (this: VaoWrapper) {
    createObject.call(this);
    if (this === settingUp) return;
    // it points at the buffer its wrapper is on now, any slot of the ring: Phaser makes it on first use
    const on = this.attributeBufferLayouts?.[0]?.buffer.webGLBuffer;
    if (on && this.vertexArrayObject) objects.set(this, new Map([[on, this.vertexArrayObject]]));
  };
  vaos.destroy = function (this: VaoWrapper) {
    const gl = this.renderer?.gl;
    for (const object of objects.get(this)?.values() ?? []) if (object !== this.vertexArrayObject) gl?.deleteVertexArray(object);
    objects.delete(this);
    destroyObject.call(this);
  };
}
