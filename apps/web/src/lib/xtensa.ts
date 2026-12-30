// Ahead-of-time backend for the validated scalar subset emitted by FLUX Clang.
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
  scalar() {
    const t = this.byte();
    if (t < 0x7c || t > 0x7f) throw Error("Native expects a scalar value");
    return t;
  }
  literal(op: number): [number, number] {
    if (op === 0x41) return [this.leb(true), 0];
    if (op === 0x42) {
      let n = 0n;
      for (let shift = 0n; shift < 70n; shift += 7n) {
        const b = this.byte();
        if (shift === 63n && b !== 0 && b !== 127)
          throw Error("Invalid signed 64-bit integer");
        n |= BigInt(b & 127) << shift;
        if (b < 128) {
          if (b & 64) n |= -1n << (shift + 7n);
          return [
            Number(BigInt.asIntN(32, n)),
            Number(BigInt.asIntN(32, n >> 32n)),
          ];
        }
      }
    }
    if (op === 0x43 || op === 0x44) {
      const raw = this.read(op === 0x43 ? 4 : 8);
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      return [view.getInt32(0, true), op === 0x44 ? view.getInt32(4, true) : 0];
    }
    throw Error("Unsupported numeric initializer");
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
type Signature = { params: number; result: number; integerOnly: boolean };

export function lowerXtensa(bytes: Uint8Array) {
  const moduleReader = new Reader(bytes);
  for (const b of [0, 97, 115, 109, 1, 0, 0, 0]) moduleReader.expect(b);
  const code = new Uint8Array(131072);
  const data = new Uint8Array(17408);
  data.set([0x46, 0x58, 2]);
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
        r.expect(96);
        const params = r.leb();
        if (params > 16)
          throw Error("Native supports up to 16 scalar parameters");
        let integerOnly = true;
        for (let i = 0; i < params; i++)
          if (r.scalar() !== 127) integerOnly = false;
        const result = r.leb();
        if (result > 1) throw Error("Multiple return values are unsupported");
        if (result && r.scalar() !== 127) integerOnly = false;
        types.push({ params, result, integerOnly });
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
        if (
          id === 2 &&
          (!type.integerOnly || type.params !== 3 || type.result !== 1)
        )
          throw Error("Invalid API signature");
        funcs.push(type);
        labels.push({});
      } else if (id === 6) {
        r.scalar();
        r.byte();
        if (globals >= 28) throw Error("Too many native globals");
        const [lo, hi] = r.literal(r.byte());
        r.expect(11);
        pool.setInt32(24 + 8 * globals, lo, true);
        pool.setInt32(28 + 8 * globals++, hi, true);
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
      throw Error("Generated Xtensa code exceeds 128 KiB");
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
    const index = literals.get(value) ?? 64 + literals.size;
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
    emit(0x040136); // entry a1,512. Reserve spill space at both ends.
    let locals = sig.params;
    for (let n = r.leb(); n; n--) {
      locals += r.leb();
      r.scalar();
    }
    if (locals > 48) throw Error("Too many native locals");
    // Each slot holds a pair of words. Direct calls pass a pointer in a3
    // to the caller's argument area. The result returns in a2:a3.
    function frame(index: number) {
      return 4 + 2 * index;
    }
    for (let j = 0; j < sig.params * 2; j++) {
      load(4, j, 3);
      store(4, 4 + j);
    }
    if (locals > sig.params) constant(4, 0);
    for (let j = 2 * sig.params; j < 2 * locals; j++) store(4, 4 + j);
    let depth = 0;
    function push(reg: number, high?: number) {
      if (locals + depth >= 54) throw Error("Native frame exceeds 54 values");
      const word = frame(locals + depth++);
      store(reg, word);
      if (high !== undefined) store(high, word + 1);
    }
    function pop(reg: number, high?: number) {
      if (!depth) throw Error("Unsupported native stack shape");
      const word = frame(locals + --depth);
      load(reg, word);
      if (high !== undefined) load(high, word + 1);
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
        if (type !== 64 && (type < 124 || type > 127))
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
          result: +(type !== 64),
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
          if (sig.result) pop(2, 3);
          emit(0x90);
        }
      } else if (op === 14) {
        // A switch selector is unsigned. Out-of-range values take the default.
        const count = r.leb();
        pop(4);
        for (let j = 0; j <= count; j++) {
          const dest = blocks[blocks.length - 1 - r.leb()]!;
          if (dest.kind !== 3 && dest.result && depth !== dest.depth + 1)
            throw Error("Unsupported switch result");
          if (j < count) {
            constant(5, j);
            emit(0x029457); // bne a4,a5,skip
          }
          jump(dest.kind === 3 ? dest.start : dest.end);
        }
      } else if (op === 12 || op === 13 || op === 15) {
        const dest = blocks[op === 15 ? 0 : blocks.length - 1 - r.leb()]!;
        if (op === 13) pop(4);
        if (dest.kind !== 3 && dest.result && depth !== dest.depth + 1)
          throw Error("Unsupported branch result");
        if (op === 13) emit(0x002416); // beqz a4, skip J
        jump(dest.kind === 3 ? dest.start : dest.end);
      } else if (op === 0xfc) {
        const ext = r.leb();
        if (ext < 8) {
          pop(11, 12);
          constant(13, 0);
          constant(14, 0);
        } else if (ext === 10 || ext === 11) {
          r.expect(0);
          if (ext === 10) r.expect(0);
          pop(13);
          pop(12);
          pop(11);
          constant(14, 0);
        } else throw Error("Unsupported native bulk operation " + ext);
        constant(10, 0x100 + ext);
        host(4);
        if (ext < 8) push(10, 11);
      } else if (op === 16) {
        const target = r.leb(),
          type = funcs[target]!;
        const slot = imports[target];
        if (slot !== undefined) {
          for (let j = type.params - 1; j >= 0; j--) pop(10 + j);
          host(slot);
        } else {
          depth -= type.params;
          if (depth < 0) throw Error("Missing native arguments");
          constant(4, frame(locals + depth) * 4);
          emit(0x80b140); // add a11,a1,a4
          emit(0x20a220); // mov a10,a2
          jump(labels[target]!, true);
          edges[fn]!.add(target);
        }
        if (type.result) push(10, 11);
      } else if (op === 26) pop(4);
      else if (op === 27) {
        pop(6);
        pop(5, 8);
        pop(4, 7);
        emit(0x834560);
        emit(0x837860);
        push(4, 7);
      } else if (op >= 32 && op <= 36) {
        const idx = r.leb(),
          base = op >= 35 ? 2 : 1;
        if (idx >= (base === 2 ? globals : locals))
          throw Error("Invalid variable");
        const word = base === 2 ? 6 + 2 * idx : frame(idx);
        if (op === 32 || op === 35) {
          load(4, word, base);
          load(5, word + 1, base);
        } else {
          pop(4, 5);
          store(4, word, base);
          store(5, word + 1, base);
        }
        if (op !== 33 && op !== 36) push(4, 5);
      } else if (op >= 0x28 && op <= 0x3e) {
        r.leb();
        const offset = r.leb();
        if (offset > 65535) throw Error("Invalid memory offset");
        if (op >= 0x36) pop(13, 14);
        else {
          constant(13, 0);
          constant(14, 0);
        }
        pop(11);
        constant(12, 0);
        constant(10, op);
        if (offset) {
          constant(4, offset);
          emit(0x80bb40);
          // Carry out of the low address word must trap, never wrap.
          emit(0x02bb47); // bgeu a11,a4,+6
          constant(12, 1);
        }
        host(4);
        if (op < 0x36) push(10, 11);
      } else if (op >= 65 && op <= 68) {
        const [lo, hi] = r.literal(op);
        constant(4, lo);
        constant(5, hi);
        push(4, 5);
      } else if ((op >= 0x50 && op <= 0x69) || (op >= 0x77 && op <= 0xc4)) {
        // Reinterpretation preserves the bit pattern in both words.
        if (op >= 0xbc && op <= 0xbf) continue;
        const binary =
          (op >= 0x51 && op <= 0x66) ||
          op === 0x77 ||
          op === 0x78 ||
          (op >= 0x7c && op <= 0x8a) ||
          (op >= 0x92 && op <= 0x98) ||
          (op >= 0xa0 && op <= 0xa6);
        if (binary) pop(13, 14);
        else {
          constant(13, 0);
          constant(14, 0);
        }
        pop(11, 12);
        constant(10, op);
        host(4);
        push(10, 11);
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
    if (chain.has(index) || chain.size >= 28)
      throw Error("Native does not support recursion or deep calls");
    if (heights.has(index)) return heights.get(index)!;
    chain.add(index);
    let h = 1;
    for (const child of edges[index]!)
      h = Math.max(h, 1 + height(child, chain));
    chain.delete(index);
    if (h > 28) throw Error("Native call chain too deep");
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
