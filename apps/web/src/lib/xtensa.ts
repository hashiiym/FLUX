// Ahead-of-time backend for the validated integer subset emitted by FLUX Clang.
// The intermediate module is never placed in firmware. Each operand has a
// fixed stack-frame slot. Registers a4-a6 hold temporaries and a2 the context.
class Reader {
  pos = 0;
  constructor(readonly bytes: Uint8Array) {}
  read(n: number) {
    const start = this.pos;
    this.pos += n;
    if (n < 0 || this.pos > this.bytes.length) throw Error("Truncated module");
    return this.bytes.subarray(start, this.pos);
  }
  byte() {
    return this.read(1)[0]!;
  }
  expect(n: number) {
    if (this.byte() !== n)
      throw Error("Unsupported Native module layout or value type");
  }
  leb(signed = false) {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = this.byte();
      value |= (b & 127) << shift;
      if (b < 128) {
        if (!signed) return value >>> 0;
        if (shift < 28 && b & 64) value |= -1 << (shift + 7);
        return value;
      }
    }
    throw Error("Invalid integer");
  }
  name() {
    return new TextDecoder().decode(this.read(this.leb()));
  }
  constant() {
    this.expect(0x41);
    const n = this.leb(true);
    this.expect(11);
    return n;
  }
}

type Label = { pc?: number };
type Block = {
  kind: number;
  depth: number;
  result: number;
  start: Label;
  end: Label;
  otherwise?: Label;
};
type Signature = { params: number; result: number };

export function lowerXtensa(bytes: Uint8Array) {
  const moduleReader = new Reader(bytes);
  for (const b of [0, 97, 115, 109, 1, 0, 0, 0]) moduleReader.expect(b);
  const code = new Uint8Array(32768);
  const data = new Uint8Array(17408);
  data.set([0x46, 0x58, 1]);
  const pool = new DataView(data.buffer);
  const literals = new Map<number, number>();
  const types: Signature[] = [],
    funcs: Signature[] = [],
    labels: Label[] = [];
  const imports: number[] = [],
    bodies: Reader[] = [];
  const exports = new Map<string, number>();
  let globals = 0;
  while (moduleReader.pos < bytes.length) {
    const id = moduleReader.byte(),
      r = new Reader(moduleReader.read(moduleReader.leb()));
    if (id === 0 || id === 4 || id === 5) continue;
    if (![1, 2, 3, 6, 7, 10, 11].includes(id))
      throw Error("Native does not support module section " + id);
    for (let n = r.leb(); n > 0; n--) {
      if (id === 1) {
        const params = r.byte() === 96 ? r.leb() : 100;
        if (params > 5)
          throw Error("Native supports up to five integer parameters");
        for (let i = 0; i < params; i++) r.expect(127);
        const result = r.leb();
        if (result) r.expect(127);
        types.push({ params, result });
      } else if (id === 2 || id === 3) {
        if (id === 2) {
          const space = r.name(),
            name = r.name();
          const slot = ["flux_io", "flux_net", "", "flux_hw"].indexOf(name);
          if (space !== "env" || slot < 0 || slot === 2)
            throw Error("Unsupported import " + name);
          r.expect(0);
          imports.push(slot);
        }
        const type = types[r.leb()]!;
        if (id === 2 && (type.params !== 3 || type.result !== 1))
          throw Error("Invalid API signature");
        funcs.push(type);
        labels.push({});
      } else if (id === 6) {
        r.expect(127);
        r.byte();
        if (globals >= 28) throw Error("Too many native globals");
        pool.setInt32(16 + 4 * globals++, r.constant(), true);
      } else if (id === 7) {
        const name = r.name(),
          kind = r.byte(),
          index = r.leb();
        if (kind === 0) exports.set(name, index);
      } else if (id === 10) bodies.push(new Reader(r.read(r.leb())));
      else {
        r.expect(0);
        const address = r.constant(),
          segment = r.read(r.leb());
        if (address < 0 || address + segment.length > 16384)
          throw Error("Native initialized data exceeds 16 KiB");
        data.set(segment, 1024 + address);
      }
    }
    if (r.pos !== r.bytes.length) throw Error("Invalid section length");
  }
  const patches: { at: number; target: Label; call: boolean }[] = [];
  let pc = 0;
  function emit(word: number) {
    if (pc + 3 > code.length)
      throw Error("Generated Xtensa code exceeds 32 KiB");
    code[pc++] = word;
    code[pc++] = word >>> 8;
    code[pc++] = word >>> 16;
  }
  function jump(target: Label, call = false) {
    patches.push({ at: pc, target, call });
    emit(0);
  }
  function load(reg: number, word: number, base = 1) {
    emit(0x2002 | (reg << 4) | (base << 8) | (word << 16));
  }
  function store(reg: number, word: number, base = 1) {
    emit(0x6002 | (reg << 4) | (base << 8) | (word << 16));
  }
  function constant(reg: number, value: number) {
    if (value >= -2048 && value <= 2047) {
      emit(0xa002 | (reg << 4) | (value & 0xf00) | ((value & 255) << 16));
      return;
    }
    const index = literals.get(value) ?? 32 + literals.size;
    if (index > 255) throw Error("Native constant pool is full");
    literals.set(value, index);
    pool.setInt32(index * 4, value, true);
    load(reg, index, 2);
  }
  for (const name of ["beginSketch", "runSketch"]) {
    const idx = exports.get(name);
    if (
      idx === undefined ||
      idx < imports.length ||
      funcs[idx]!.params ||
      funcs[idx]!.result
    )
      throw Error("Missing native entry " + name);
    jump(labels[idx]!);
    pc++;
  }
  const edges = funcs.map(() => new Set<number>());
  for (const [i, r] of bodies.entries()) {
    const fn = i + imports.length,
      sig = funcs[fn]!;
    pc = (pc + 3) & ~3;
    labels[fn]!.pc = pc;
    emit(0x020136); // entry a1,256. Reserve spill space at both ends.
    let locals = sig.params;
    for (let n = r.leb(); n; n--) {
      locals += r.leb();
      r.expect(127);
    }
    if (locals > 48) throw Error("Too many native locals");
    if (locals > sig.params) constant(9, 0);
    for (let j = 0; j < locals; j++) store(j < sig.params ? 3 + j : 9, 4 + j);
    let depth = 0;
    function push(reg: number) {
      if (locals + depth >= 54) throw Error("Native frame exceeds 54 values");
      store(reg, 4 + locals + depth++);
    }
    function pop(reg: number) {
      if (!depth) throw Error("Unsupported native stack shape");
      load(reg, 4 + locals + --depth);
    }
    function host(slot: number) {
      load(6, slot, 2);
      emit(0x0006e0);
    } // callx8 a6
    const blocks: Block[] = [
      { kind: 0, depth: 0, result: sig.result, start: {}, end: {} },
    ];
    while (blocks.length) {
      const op = r.byte(),
        block = blocks[blocks.length - 1]!;
      if (op === 1) continue;
      if (op >= 2 && op <= 4) {
        const type = r.byte();
        if (type !== 64 && type !== 127)
          throw Error("Unsupported block signature");
        const otherwise: Label | undefined = op === 4 ? {} : undefined;
        if (otherwise) {
          pop(4);
          emit(0x002456);
          jump(otherwise);
        }
        blocks.push({
          kind: op,
          depth,
          result: +(type === 127),
          start: { pc },
          end: {},
          otherwise,
        });
      } else if (op === 5) {
        jump(block.end);
        block.otherwise!.pc = pc;
        depth = block.depth;
      } else if (op === 11) {
        if (block.otherwise && block.otherwise.pc === undefined)
          block.otherwise.pc = pc;
        block.end.pc = pc;
        depth = block.depth + block.result;
        blocks.pop();
        if (!blocks.length) {
          if (sig.result) pop(2);
          emit(0x90);
        }
      } else if (op === 12 || op === 13 || op === 15) {
        const dest = blocks[op === 15 ? 0 : blocks.length - 1 - r.leb()]!;
        if (op === 13) pop(4);
        if (dest.kind !== 3 && dest.result && depth !== dest.depth + 1)
          throw Error("Unsupported branch result");
        if (op === 13) emit(0x002416); // beqz a4, skip J
        jump(dest.kind === 3 ? dest.start : dest.end);
      } else if (op === 16) {
        const target = r.leb(),
          type = funcs[target]!;
        const slot = imports[target];
        for (let j = type.params - 1; j >= 0; j--)
          pop((slot === undefined ? 11 : 10) + j);
        if (slot !== undefined) host(slot);
        else {
          emit(0x20a220);
          jump(labels[target]!, true);
          edges[fn]!.add(target);
        }
        if (type.result) push(10);
      } else if (op === 26) pop(4);
      else if (op === 27) {
        pop(6);
        pop(5);
        pop(4);
        emit(0x834560);
        push(4);
      } else if (op >= 32 && op <= 36) {
        const idx = r.leb(),
          base = op >= 35 ? 2 : 1;
        if (idx >= (base === 2 ? globals : locals))
          throw Error("Invalid variable");
        if (op === 32 || op === 35) load(4, idx + 4, base);
        else {
          pop(4);
          store(4, idx + 4, base);
        }
        if (op !== 33 && op !== 36) push(4);
      } else if ([40, 44, 45, 46, 47, 54, 58, 59].includes(op)) {
        r.leb();
        const offset = r.leb();
        if (offset > 65535) throw Error("Invalid memory offset");
        if (op >= 54) pop(12);
        else constant(12, 0);
        pop(11);
        constant(10, op);
        if (offset) {
          constant(4, offset);
          emit(0x80bb40);
        }
        host(2);
        if (op < 54) push(10);
      } else if (op === 65) {
        constant(4, r.leb(true));
        push(4);
      } else if (op >= 69 && op <= 79) {
        if (op === 69) constant(5, 0);
        else pop(5);
        pop(4);
        const cond = [1, 1, 9, 2, 3, 2, 3, 10, 11, 10, 11][op - 69]!;
        constant(6, 1);
        emit(
          0x020000 |
            (cond << 12) |
            ([74, 75, 76, 77].includes(op) ? 0x547 : 0x457),
        );
        constant(6, 0);
        push(6);
      } else if (op >= 106 && op <= 115) {
        pop(5);
        pop(4);
        emit(
          ([0x80, 0xc0, 0x82, 0xd2, 0xc2, 0xf2, 0xe2, 0x10, 0x20, 0x30][
            op - 106
          ]! <<
            16) |
            0x4450,
        );
        push(4);
      } else if (op >= 116 && op <= 118) {
        pop(5);
        pop(4);
        emit(op === 116 ? 0x401500 : 0x400500);
        emit([0xa14400, 0xb14040, 0x914040][op - 116]!);
        push(4);
      } else
        throw Error(
          "Native cannot lower opcode 0x" +
            op.toString(16) +
            ". Try Browser C++.",
        );
    }
    if (r.pos !== r.bytes.length) throw Error("Invalid function body");
  }
  const heights = new Map<number, number>();
  function height(index: number, chain: Set<number>): number {
    if (chain.has(index) || chain.size >= 40)
      throw Error("Native does not support recursion or deep calls");
    if (heights.has(index)) return heights.get(index)!;
    chain.add(index);
    let h = 1;
    for (const child of edges[index]!)
      h = Math.max(h, 1 + height(child, chain));
    chain.delete(index);
    if (h > 40) throw Error("Native call chain too deep");
    heights.set(index, h);
    return h;
  }
  for (const idx of exports.values()) height(idx, new Set());
  const length = pc;
  for (const { at, target, call } of patches) {
    if (target.pc === undefined) throw Error("Unresolved native symbol");
    pc = at;
    const delta = target.pc - (call ? at & ~3 : at) - 4;
    emit((delta << (call ? 4 : 6)) | (call ? 0x25 : 6));
  }
  return { code: code.slice(0, length), data };
}
