import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import { verifySegments } from "../src/lib/build-artifact";
import type { buildCpp } from "../src/lib/cpp-build";

import { nativeSensor } from "../src/lib/cpp-build";
import type { Header } from "../src/lib/cpp-build";

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "chromium-desktop");
  test.setTimeout(180000);
  const sdk = await build({
    entryPoints: ["src/lib/cpp-build.ts"],
    globalName: "testSdk",
    bundle: true,
    write: false,
  });
  await page.goto("/");
  await page.addScriptTag({ content: sdk.outputFiles[0]!.text });
});

async function boot(page: Page, source: string, headers: Header[] = []) {
  const parts = await page.evaluate(
    async ({ source, headers }) => {
      const { testSdk } = window as unknown as {
        testSdk: { buildCpp: typeof buildCpp };
      };
      return testSdk.buildCpp(
        source,
        headers,
        new AbortController().signal,
        true,
      );
    },
    { source, headers },
  );
  const verified = await verifySegments(parts);
  expect(verified["flux_native.ino.bin"]).toBeDefined();
  const flash = Buffer.alloc(4194304, 255);
  for (const segment of parts)
    flash.set(verified[segment.name]!, segment.address);
  const logs = execFileSync(process.execPath, ["scripts/boot-native.mjs"], {
    input: flash,
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const uart = JSON.parse(logs.match(/UART-RESULT (".*")/)![1]!) as string;
  return uart.replaceAll("\r", "").split("FLUX Native v2\n")[1] ?? uart;
}

test("browser generates a native image with Wire, SPI and a separate C++ file", async ({
  page,
}) => {
  const uart = await boot(
    page,
    `#include <Wire.h>
#include <SPI.h>
extern int twice(int);
void setup(){
  Serial.println("test starting");
  for (int i=0;i<5;i++) Serial.println(twice(i));
  analogWrite(27,128);
  if (Wire.begin()) Serial.println("I2C ready");
  SPI.begin();
  Serial.println(SPI.transfer(85));
}
void loop(){Serial.println("TEST DONE"); delay(1000);}`,
    [{ name: "scale.cpp", content: "int twice(int x){return 2*x;}" }],
  );
  expect(uart).toContain(
    "test starting\n0\n2\n4\n6\n8\nI2C ready\n85\nTEST DONE",
  );
});

test("Phase 16 sensor example runs repeated floating-point calculations", async ({
  page,
}) => {
  const sketch = nativeSensor.files[0]!.content.replace(
    "delay(1000);",
    'if(count==2)Serial.println("TEST DONE");delay(100);',
  );
  expect(await boot(page, sketch)).toContain(
    "1 | 1.650 V\n2 | 1.650 V\nTEST DONE",
  );
});

test("Phase 16 arrays, mixed arguments and signed 64-bit operators", async ({
  page,
}) => {
  const sketch = `#include <math.h>
#include <array>
volatile long long big = 5000000001LL;
volatile double voltage = 2.25;
volatile unsigned idx = 3;
struct Reading { double volts; long long time; };
__attribute__((noinline)) double compute(double a, float b, int c, long long t, int count, double bias) {
  return (a+b+c+t%100)*count+bias;
}
void setup(){
  std::array<Reading,2> data={Reading{voltage,big},Reading{voltage+1,big+1}};
  auto copy=data;
  auto r=copy[idx%2];
  Serial.println(r.time);
  Serial.println(r.volts,3);
  Serial.println(compute(r.volts,1.5f,3,r.time,2,0.25),4);
  Serial.println(sqrt(voltage),3);
  Serial.println(-big);
  Serial.println(big*3%10000);
  Serial.println((big<<2)+7);
  Serial.println(double(big)/1e9,6);
  Serial.println("TEST DONE");
}
void loop(){delay(500);}
`;
  expect(await boot(page, sketch)).toContain(
    "5000000002\n3.250\n19.7500\n1.500\n-5000000001\n3\n20000000011\n5.000000\nTEST DONE",
  );
});

test("Phase 16 math functions and switch dispatch", async ({ page }) => {
  const sketch = `#include <math.h>
volatile float f=2.25f;
volatile double d=-3.75;
void setup(){
  Serial.println(sqrtf(f), 3);
  Serial.println(round(d), 2);
  Serial.println(fabs(d), 3);
  Serial.println(ceil(d),2);
  Serial.println(floor(d),2);
  Serial.println(sin(f),4);
  Serial.println("TEST DONE");
}
void loop(){delay(500);}
`;
  expect(await boot(page, sketch)).toContain(
    "1.500\n-4.00\n3.750\n-3.00\n-4.00\n0.7781\nTEST DONE",
  );
});

test("Phase 16 non-inline template calls and narrowing", async ({ page }) => {
  const sketch = `template<class T> class Sensor {
  T gain;
public:
  Sensor(T g) : gain(g) {}
  __attribute__((noinline)) T scale(T x, T bias) const { return (x*gain)+bias; }
};
volatile int sample=2048;
volatile double zero=0.125;
volatile long long ticks=5000000000LL;
void setup(){
  Serial.begin(115200);
  Sensor<float> volts(3.3f);
  float v=volts.scale(sample/4096.0f,0.0f);
  Serial.println(v,3);
  double corrected = (double(v)+zero)/2.0;
  Serial.println(corrected,4);
  Serial.println(ticks+sample);
  Serial.println(v>1.5f?"high":"low");
  Serial.println(int(corrected*100.0));
  Serial.println("TEST DONE");
}
void loop(){delay(1000);}
`;
  expect(await boot(page, sketch)).toContain(
    "1.650\n0.8875\n5000002048\nhigh\n88\nTEST DONE",
  );
});
