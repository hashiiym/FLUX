// Fixed instruction set shared with firmware/esp32/flux_gpio. No source evaluation.
const outputPins = new Set([2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33]);

export function compileGpio(source: string) {
  const constants = new Map<string, number>();
  const outputs = new Set<number>();
  const bytes: number[] = [];
  function emit(op: number, pin = 0, value = 0) {
    bytes.push(op, pin, value & 255, value >> 8);
  }
  function number(token: string) {
    const value = constants.get(token) ?? (/^(0|[1-9]\d*)$/.test(token) ? Number(token) : NaN);
    if (!Number.isInteger(value) || value > 65535) throw Error("Expected a number from 0 to 65535 or a defined constant.");
    return value;
  }

  let text = source.replace(/"[^"\n]*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, match => match.startsWith("/") ? " " : match).trim();
  while (text.startsWith("#define") || text.startsWith("const ")) {
    const declaration = /^(?:#define\s+([a-zA-Z_]\w*)[ \t]+(\d+)[ \t]*(?:\r?\n|$)|const\s+int\s+([a-zA-Z_]\w*)\s*=\s*(\d+)\s*;)/.exec(text);
    if (!declaration) throw Error("Use a numeric #define or const int before setup().");
    const name = declaration[1] ?? declaration[3]!;
    if (constants.has(name) || ["HIGH","LOW","OUTPUT"].includes(name)) throw Error("Invalid or duplicate constant.");
    constants.set(name, number(declaration[2] ?? declaration[4]!));
    text = text.slice(declaration[0].length).trim();
  }
  const sketch = /^void\s+setup\s*\(\s*\)\s*\{([^{}]*)\}\s*void\s+loop\s*\(\s*\)\s*\{([^{}]*)\}$/.exec(text);
  if (!sketch) throw Error("Browser GPIO supports one .ino with setup() and loop(). Use Cloud Compile for libraries and full C++.");
  let serial = false;
  let loopDelay = false;
  for (const block of [1, 2]) {
    if (block === 2) emit(6);
    let body = sketch[block]!.trim();
    while (body) {
      const statement = /^(pinMode|digitalWrite|delay|Serial\.begin|Serial\.println)\s*\(\s*("[^"\\\r\n]*"|[\w,\s]+)\s*\)\s*;/.exec(body);
      if (!statement) throw Error("Unsupported GPIO statement or missing semicolon near " + body.slice(0, 32));
      body = body.slice(statement[0].length).trim();
      const call = statement[1];
      const arg = statement[2]!.trim();
      if (call === "Serial.begin" && arg === "115200") {
        serial = true;
        emit(4);
      } else if (call === "Serial.println" && serial && arg.startsWith('"')) {
        const message = new TextEncoder().encode(arg.slice(1,-1));
        if (message.length > 256) throw Error("Serial message exceeds 256 bytes.");
        emit(5, 0, message.length);
        bytes.push(...message);
      } else if (call === "delay") {
        const ms = number(arg);
        if (block === 2 && ms > 0) loopDelay = true;
        emit(3, 0, ms);
      } else if (call === "pinMode" || call === "digitalWrite") {
        const args = arg.split(",").map(s => s.trim());
        const pin = number(args[0]!);
        if (!outputPins.has(pin) || args.length !== 2) throw Error("Choose a supported ESP32 output pin and exactly two arguments.");
        if (call === "pinMode" && args[1] === "OUTPUT") {
          outputs.add(pin);
          emit(1,pin);
        } else if (call === "digitalWrite" && outputs.has(pin) && /^(HIGH|LOW)$/.test(args[1]!)) {
          emit(2,pin,args[1] === "HIGH" ? 1 : 0);
        } else throw Error("Use pinMode(pin, OUTPUT) before digitalWrite(pin, HIGH or LOW).");
      } else throw Error("Use Serial.begin(115200) and Serial.println with plain quoted text.");
      if (bytes.length > 2044) throw Error("GPIO program exceeds 2048 bytes.");
    }
  }
  if (!loopDelay) throw Error("Include a positive delay in loop().");
  emit(7);
  return Uint8Array.from(bytes);
}
