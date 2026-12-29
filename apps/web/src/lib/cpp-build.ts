import { packageCpp } from "./gpio-image";

export type Header = {name: string; content: string};

export async function buildCpp(source: string, headers: Header[], signal: AbortSignal) {
  signal.throwIfAborted();
  if (new TextEncoder().encode(source).length > 65536) throw Error("Source exceeds 64 KiB.");
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const worker = new Worker("/cpp-v1/compiler.js");
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    };
    const fail = (reason: string) => { stop(); reject(Error(reason)); };
    const cancel = () => fail("Build cancelled.");
    const timer = setTimeout(() => fail("C++ build timed out. Check your connection or simplify the sketch."), 120000);
    signal.addEventListener("abort", cancel, {once:true});
    worker.onerror = () => fail("Cannot start C++ compiler. Reload FLUX and retry.");
    worker.onmessage = ({data}) => {
      if (data.error) return fail(data.error);
      stop();
      resolve(data.bytes);
    };
    worker.postMessage({source, headers});
  });
  return packageCpp(bytes, signal);
}

export const cppBlink = {
  id: "cpp-blink",
  label: "C++ Blink",
  description: "Use Build C++ in Browser for a five-pulse LED cycle on GPIO 27.",
  files: [{name: "pulse.ino", content: `const int led = 27;
int interval = 500;

void setup() {
  pinMode(led, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  for (int i = 0; i < 5; ++i) {
    digitalWrite(led, HIGH);
    delay(interval);
    digitalWrite(led, LOW);
    delay(interval);
  }
  Serial.println("Cycle completed");
  delay(2000);
}
`}]
};
