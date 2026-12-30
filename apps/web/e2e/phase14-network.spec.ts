import {expect, test} from "@playwright/test";
import {cppTelemetry} from "../src/lib/cpp-build";

test("browser compiles the FLUX telemetry example and a portable multi-file JSON sketch", async ({page},info) => {
  test.skip(info.project.name !== "chromium-desktop");
  test.setTimeout(180000);
  await page.goto("/");
  const output = await page.evaluate(async example => {
    const load = async (source:string, headers:{name:string;content:string}[]) => {
      const data = await new Promise<{bytes:Uint8Array<ArrayBuffer>;network:boolean}>((resolve,reject) => {
        const worker = new Worker("/cpp-v1/compiler.js");
        worker.onmessage = ({data}) => {
          worker.terminate();
          if (data.error) reject(Error(data.error));
          else resolve(data);
        };
        worker.onerror = e => {worker.terminate(); reject(Error(e.message));};
        worker.postMessage({source,headers});
      });
      let serial = "";
      const calls:number[] = [];
      let channel = "";
      const mod = await WebAssembly.compile(data.bytes);
      const instance = await WebAssembly.instantiate(mod,{env:{
        flux_io(op:number,c:number){ if (op === 4) serial += String.fromCharCode(c); return 0; },
        flux_net(op:number,ptr:number,v:number){
          calls.push(op);
          if (op === 11 && v === -42) {
            const memory = instance.exports.memory as WebAssembly.Memory;
            channel = new TextDecoder().decode(new Uint8Array(memory.buffer,ptr,4));
          }
          return op === 4 ? -42 : 1;
        }
      }});
      (instance.exports.beginSketch as CallableFunction)();
      (instance.exports.runSketch as CallableFunction)();
      return {serial,calls,channel,network:data.network};
    };
    const telemetry = await load(example,[]);
    const json = await load('#include "Scale.h"\nvoid setup(){ Serial.println(scale(5)); } void loop(){}',[
      {name:"ArduinoJson.h",content:await (await fetch("/cpp-v1/libraries/7.4.3/ArduinoJson.h")).text()},
      {name:"Scale.h",content:"int scale(int);"},
      {name:"Scale.cpp",content:'#include "Scale.h"\n#include <ArduinoJson.h>\nint scale(int x){JsonDocument doc;doc["n"]=x;return 2*doc["n"].as<int>();}'}
    ]);
    return {telemetry,json};
  },cppTelemetry.files[0]!.content);
  expect(output.telemetry).toMatchObject({network:true,channel:"rssi",calls:[0,2,4,11],serial:"Published rssi\r\n"});
  expect(output.json).toMatchObject({network:false,serial:"10\r\n"});
});
