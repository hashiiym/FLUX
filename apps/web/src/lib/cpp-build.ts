import { lowerXtensa } from "./xtensa";
import { packageCpp, packageNative } from "./gpio-image";

export type Header = {name: string; content: string};

export async function buildCpp(source: string, headers: Header[], signal: AbortSignal, native = false) {
  signal.throwIfAborted();
  if (new TextEncoder().encode(source).length > 65536) throw Error("Source exceeds 64 KiB.");
  const {bytes, network} = await new Promise<{bytes: Uint8Array; network: boolean}>((resolve, reject) => {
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
      resolve(data);
    };
    worker.postMessage({source, headers, native});
  });
  if (native) {
    const {code, data} = lowerXtensa(bytes);
    return packageNative(code, data, signal);
  }
  return packageCpp(bytes, signal, network);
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

export const cppTelemetry = {
  id: "cpp-telemetry",
  label: "FLUX Wi-Fi telemetry",
  description: "Publish signal strength over MQTT with credentials stored over USB.",
  files: [{name: "signal.ino", content: `#include <WiFi.h>
#include <FluxClient.h>

FluxClient flux;

void setup() {
  Serial.begin(115200);
  if (!flux.begin()) Serial.println("Configure this board in Quick Setup");
  // Optional dashboard command for a wired LED:
  // flux.bindSwitch("led", 27);
}

void loop() {
  // FLUX services Wi-Fi and MQTT between calls to loop().
  if (flux.shouldPublishNow()) {
    if (flux.publishSingle("rssi", WiFi.RSSI())) Serial.println("Published rssi");
  }
  delay(50);
}
`}]
};

export function splitProject(files: Header[], installed: Header[]) {
  const main = files.filter(f => /\.ino$/i.test(f.name));
  if (main.length !== 1) throw Error("Keep exactly one .ino in your browser project.");
  const headers = [...installed, ...files.filter(file => file !== main[0])];
  const seen = new Set(["arduino.h","fluxclient.h","wifi.h","sketch.cpp"]);
  for (const {name} of headers) {
    if (seen.has(name.toLowerCase()) || name.includes("..") || name.length > 64 ||
      !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*\.(h|hpp|cpp|c)$/.test(name))
      throw Error("Duplicate, reserved or unsupported library file: " + name);
    seen.add(name.toLowerCase());
  }
  return {source: main[0]!.content, headers};
}

export const nativeSensor = {
  id: "native-sensor",
  label: "Native sensor calibration",
  description: "Build Native and open Serial at 115200. Uses a simulated reading so no sensor is required.",
  files: [{name:"calibration.ino",content:`// Select Build Native. Expected output for 2048 is 1.650 V.
template<class T>
struct Calibration {
  T gain;
  T offset;
  T apply(T reading) const { return reading * gain + offset; }
};

Calibration<float> scale = {3.3f / 4096.0f, 0.0f};
volatile int sample = 2048;  // Simulated 12-bit reading
unsigned long long count = 0;

void setup() {
  Serial.begin(115200);
}

void loop() {
  float voltage = scale.apply(sample);
  Serial.print(++count);
  Serial.print(" | ");
  Serial.print(voltage, 3);
  Serial.println(" V");
  delay(1000);
}
`}]
};
