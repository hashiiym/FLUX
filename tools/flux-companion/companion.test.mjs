import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCompileArgs,
  clampTimeoutMs,
  classifyCompanionError,
  isAllowedOrigin,
  isLoopbackAddress,
  maskCompanionSecrets,
  mergeAndRankSerialPorts,
  validateCompilePayload,
  validateSerialPort,
  validateSketchFiles,
  validateUploadPayload,
  verifyCompanionToken,
} from "./companion-core.mjs";

test("loopback and origin allowlist reject non-local hosts and unknown origins", () => {
  assert.equal(isLoopbackAddress("127.0.0.1"), true);
  assert.equal(isLoopbackAddress("::1"), true);
  assert.equal(isLoopbackAddress("192.168.1.25"), false);

  assert.equal(isAllowedOrigin("http://localhost:3000"), true);
  assert.equal(isAllowedOrigin("https://fluxiot.vercel.app"), true);
  assert.equal(isAllowedOrigin("https://evil.example.com"), false);
});

test("pairing token uses constant-time comparison and rejects invalid tokens", () => {
  const token = "a".repeat(48);
  assert.equal(verifyCompanionToken(token, token), true);
  assert.equal(verifyCompanionToken(token, "b".repeat(48)), false);
  assert.equal(verifyCompanionToken(token, "short"), false);
});

test("sketch validation blocks traversal names, missing .ino, and unsupported extensions", () => {
  assert.equal(
    validateSketchFiles([{ name: "../evil.ino", content: "void setup(){}" }]).ok,
    false
  );
  assert.equal(
    validateSketchFiles([{ name: "script.py", content: "print(1)" }]).ok,
    false
  );
  assert.equal(
    validateSketchFiles([{ name: "secrets.h", content: "#pragma once" }]).ok,
    false
  );
  assert.equal(
    validateSketchFiles([
      { name: "main.ino", content: "void setup(){} void loop(){}" },
      { name: "secrets.h", content: "#pragma once" },
    ]).ok,
    true
  );
});

test("compile & upload validators enforce approved FQBN, valid port, and overwrite confirmation", () => {
  const files = [{ name: "flux.ino", content: "void setup(){} void loop(){}" }];
  assert.equal(validateCompilePayload({ fqbn: "arduino:avr:uno", files }).ok, false);
  assert.equal(validateCompilePayload({ fqbn: "esp32:esp32:esp32", files }).ok, true);

  assert.equal(
    validateUploadPayload({ fqbn: "esp32:esp32:esp32", files, port: "COM5", confirmOverwrite: false }).ok,
    false
  );
  assert.equal(
    validateUploadPayload({ fqbn: "esp32:esp32:esp32", files, port: "COM5; calc", confirmOverwrite: true }).ok,
    false
  );
  assert.equal(
    validateUploadPayload({ fqbn: "esp32:esp32:esp32", files, port: "COM5", confirmOverwrite: true }).ok,
    true
  );
  assert.equal(validateSerialPort("/dev/ttyUSB0"), true);
  assert.equal(clampTimeoutMs("9999999", 300000), 600000);
  assert.equal(clampTimeoutMs("bad", 300000), 300000);
  const compileArgs = buildCompileArgs(
    "esp32:esp32:esp32",
    "C:/temp/flux_sketch",
    "C:/temp/build",
    "C:/temp/cache"
  );
  assert.deepEqual(compileArgs, [
    "compile",
    "--fqbn",
    "esp32:esp32:esp32",
    "--no-color",
    "--output-dir",
    "C:/temp/build",
    "--build-path",
    "C:/temp/cache",
    "C:/temp/flux_sketch",
  ]);
});

test("mergeAndRankSerialPorts prioritizes unknown-board USB CP210x adapters ahead of Bluetooth links", () => {
  const ranked = mergeAndRankSerialPorts({
    cliDetected: [
      { port: { address: "COM11", protocol_label: "Serial Port", properties: {} } },
      { port: { address: "COM5", protocol_label: "Serial Port", properties: {} } },
      {
        port: {
          address: "COM6",
          protocol_label: "Serial Port (USB)",
          properties: { vid: "0x10C4", pid: "0xEA60" },
        },
      },
    ],
    netPorts: ["COM11", "COM5", "COM6"],
    pnpDevices: [
      { Name: "Standard Serial over Bluetooth link (COM11)", DeviceID: "BTHENUM\\{00001101}" },
      { Name: "Standard Serial over Bluetooth link (COM5)", DeviceID: "BTHENUM\\{00001101}" },
      { Name: "Silicon Labs CP210x USB to UART Bridge (COM6)", DeviceID: "USB\\VID_10C4&PID_EA60\\0001" },
    ],
  });

  assert.equal(ranked[0].address, "COM6");
  assert.equal(ranked[0].isUsb, true);
  assert.equal(ranked[0].isBluetooth, false);
  assert.equal(ranked[0].chipHint, "Silicon Labs CP210x");
  assert.equal(ranked[1].address, "COM5");
  assert.equal(ranked[2].address, "COM11");
});

test("classifyCompanionError distinguishes port busy, timeout, missing CLI, and bootloader issues", () => {
  assert.equal(classifyCompanionError("Access to the port 'COM6' is denied.").code, "PORT_BUSY");
  assert.equal(classifyCompanionError("Operation timed out after 90s").code, "TIMEOUT");
  assert.equal(classifyCompanionError("Failed to connect to ESP32: Timed out waiting for packet header").code, "BOOTLOADER_TIMEOUT");
  assert.equal(classifyCompanionError("platform 'esp32:esp32' not found").code, "ESP32_CORE_MISSING");
});

test("maskCompanionSecrets redacts bearer tokens and Wi-Fi/MQTT passwords", () => {
  const masked = maskCompanionSecrets('#define WIFI_PASSWORD "SuperSecret123!" Authorization: Bearer abcdef123456');
  assert.equal(masked.includes("SuperSecret123!"), false);
  assert.equal(masked.includes("abcdef123456"), false);
  assert.equal(masked.includes("[REDACTED]"), true);
});
