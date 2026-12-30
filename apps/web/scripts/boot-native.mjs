// Test only. Receive a 4 MiB flash image over stdin, then report UART output.
import { SimulatorWorker } from "esp32-emu";
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const flash = new Uint8Array(Buffer.concat(chunks));
if (flash.length !== 4194304) throw Error("Expected 4 MiB flash");
const sim = new SimulatorWorker();
let uart = "";
sim._onUART = b => { uart += String.fromCharCode(b); };
try {
  await sim.init("ESP32", {flashSizeMB:4,mmuPages:64,strapValue:0x13,budget:2000000}, flash);
  sim.run();
  for (let i=0; i<450; ++i) {
    await new Promise(resolve => setTimeout(resolve,100));
    sim.pollUart();
    if (/TEST DONE|Backtrace:/.test(uart)) break;
  }
  console.log("UART-RESULT",JSON.stringify(uart));
} finally {
  sim.terminate();
}
