import {test, expect} from "@playwright/test";
import {execFileSync} from "node:child_process";
import {build} from "esbuild";
import {verifySegments} from "../src/lib/build-artifact";
import type {buildCpp} from "../src/lib/cpp-build";

test("browser generates an ESP32 native image that boots and executes the edited sketch",async ({page},info) => {
  test.skip(info.project.name !== "chromium-desktop");
  test.setTimeout(180000);
  const sdk = await build({entryPoints:["src/lib/cpp-build.ts"],globalName:"testSdk",bundle:true,write:false});
  await page.goto("/");
  await page.addScriptTag({content:sdk.outputFiles[0]!.text});
  const parts = await page.evaluate(async () => {
    const {testSdk} = window as unknown as {testSdk:{buildCpp:typeof buildCpp}};
    return testSdk.buildCpp(`#include <Wire.h>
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
      [{name:"scale.cpp",content:"int twice(int x){return 2*x;}"}],new AbortController().signal,true);
  });
  const verified=await verifySegments(parts);
  expect(verified["flux_native.ino.bin"]).toBeDefined();
  const flash=Buffer.alloc(4194304,255);
  for(const segment of parts) flash.set(verified[segment.name]!,segment.address);
  const logs=execFileSync(process.execPath,["scripts/boot-native.mjs"],{input:flash,encoding:"utf8",timeout:60000,maxBuffer:8*1024*1024});
  const uart=JSON.parse(logs.match(/UART-RESULT (".*")/)![1]!) as string;
  expect(uart.replaceAll("\r","")).toContain("FLUX Native v1\ntest starting\n0\n2\n4\n6\n8\nI2C ready\n85\nTEST DONE");
});
