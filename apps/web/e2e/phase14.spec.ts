import {expect, test} from "@playwright/test";

test("browser C++ builds library sketches locally and reports missing headers", async ({page}, info) => {
  test.skip(info.project.name !== "chromium-desktop");
  test.setTimeout(180000);
  await page.goto("/");
  const count = process.env.FLUX_TEST_TEN === "1" ? 10 : 1;
  const results = await page.evaluate(async count => {
    const headers = await Promise.all(["FluxBlink.h","FluxTimer.h","FluxButton.h"].map(async name => ({
      name, content: await (await fetch("/cpp-v1/libraries/1.0.0/" + name)).text(),
    })));
    async function compile(pin:number, installed:boolean) {
      const source = `#include <FluxBlink.h>
#include <FluxTimer.h>
#include <FluxButton.h>
FluxTimer timer;
FluxButton button(26);
void setup(){ button.begin(); Serial.begin(115200); }
void loop(){
  for (int i=0; i<2; i++) fluxBlink(${pin}, 100);
  if(timer.ready(10) || button.pressed()) Serial.println("ok");
}`;
      const bytes = await new Promise<Uint8Array>((resolve,reject) => {
        const worker = new Worker("/cpp-v1/compiler.js");
        worker.onmessage = ({data}) => {
          worker.terminate();
          if (data.error) reject(Error(data.error));
          else resolve(data.bytes);
        };
        worker.onerror = e => { worker.terminate(); reject(Error(e.message)); };
        worker.postMessage({source, headers: installed ? headers : []});
      });
      const pins:number[] = [];
      const mod = await WebAssembly.compile(Uint8Array.from(bytes));
      const instance = await WebAssembly.instantiate(mod, {env: {
        flux_io(op:number, value:number){ if (op === 2) pins.push(value); return 0; },
      }});
      (instance.exports.beginSketch as CallableFunction)();
      (instance.exports.runSketch as CallableFunction)();
      return pins;
    }
    const builds = await Promise.all(Array.from({length:count}, (_,i) => compile(i < 8 ? i+12 : i+13,true)));
    const missing = await compile(27,false).then(() => "", err => err.message);
    return {builds,missing};
  },count);
  for (const [i,pins] of results.builds.entries()) expect(pins).toEqual(Array(4).fill(i < 8 ? i+12 : i+13));
  expect(results.missing).toContain("FluxBlink.h");
});
