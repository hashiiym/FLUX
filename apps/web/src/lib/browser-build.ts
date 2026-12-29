import type { CompiledFlashSegment } from "./cloud-compile-types";

export function runGpioWorker(source: string, signal: AbortSignal) {
  return new Promise<CompiledFlashSegment[]>((resolve, reject) => {
    const worker = new Worker(new URL("./gpio.worker.ts", import.meta.url));
    const stop = () => {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      stop();
      reject(new Error("Build cancelled."));
    };
    if (signal.aborted) return cancel();
    signal.addEventListener("abort", cancel, {once:true});
    worker.onerror = () => {
      stop();
      reject(new Error("Browser compiler could not start. Reload FLUX and retry."));
    };
    worker.onmessage = ({data}) => {
      stop();
      if (data.error) reject(new Error(data.error));
      else resolve(data.segments);
    };
    worker.postMessage(source);
  });
}

export const browserBlink = {
  id: "browser-blink",
  label: "Browser Blink",
  description: "Blink an external LED on GPIO 27 without cloud compilation.",
  files: [{name: "blink.ino", content: `const int LED = 27;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  digitalWrite(LED, HIGH);
  Serial.println("LED ON");
  delay(1000);
  digitalWrite(LED, LOW);
  Serial.println("LED OFF");
  delay(1000);
}
`}]
};
