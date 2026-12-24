import test from "node:test";
import assert from "node:assert/strict";
import {
  isAllowedOrigin,
  isLoopbackAddress,
  maskCompanionSecrets,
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
});

test("maskCompanionSecrets redacts bearer tokens and Wi-Fi/MQTT passwords", () => {
  const masked = maskCompanionSecrets('#define WIFI_PASSWORD "SuperSecret123!" Authorization: Bearer abcdef123456');
  assert.equal(masked.includes("SuperSecret123!"), false);
  assert.equal(masked.includes("abcdef123456"), false);
  assert.equal(masked.includes("[REDACTED]"), true);
});
