import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyWatchRevokeClose,
  evaluateAllowedSubscribe,
  evaluateDeniedConnect,
  evaluateDeniedPublish,
  evaluateDeniedSubscribe,
} from "./assertions.mjs";

test("evaluateDeniedSubscribe treats MQTT.js v5 ErrorWithSubackPacket (135 / Not authorized) as PASS", () => {
  const err = Object.assign(new Error("Subscribe error: Not authorized"), {
    packet: { cmd: "suback", granted: [135] },
  });
  const res = evaluateDeniedSubscribe({ err, granted: [{ topic: "#", qos: 1 }], packet: err.packet });
  assert.equal(res.passed, true);
  assert.equal(res.reasonCode, 135);
});

test("evaluateDeniedSubscribe treats granted qos 128/135 without Error as PASS", () => {
  const res = evaluateDeniedSubscribe({ err: null, granted: [{ topic: "#", qos: 128 }], packet: null });
  assert.equal(res.passed, true);
  assert.equal(res.reasonCode, 128);
});

test("evaluateDeniedSubscribe FAILS when unauthorized subscription is accepted", () => {
  const res = evaluateDeniedSubscribe({
    err: null,
    granted: [{ topic: "#", qos: 1 }],
    packet: { cmd: "suback", granted: [1] },
  });
  assert.equal(res.passed, false);
  assert.match(res.reason, /unexpectedly accepted/i);
});

test("evaluateDeniedSubscribe FAILS on network errors, TLS failures, and timeouts", () => {
  for (const err of [
    Object.assign(new Error("getaddrinfo ENOTFOUND broker.example"), { code: "ENOTFOUND" }),
    new Error("Subscribe timeout for #"),
    new Error("Connection closed"),
    new Error("client disconnecting"),
    new Error("unable to verify the first certificate"),
  ]) {
    const res = evaluateDeniedSubscribe({ err, granted: null, packet: null });
    assert.equal(res.passed, false, `Expected failure for: ${err.message}`);
  }
});

test("evaluateAllowedSubscribe passes on QoS 0/1 and fails on SUBACK >= 128 or error", () => {
  assert.equal(
    evaluateAllowedSubscribe({
      err: null,
      granted: [{ topic: "flux/test/device01/commands", qos: 1 }],
      packet: { granted: [1] },
    }).passed,
    true
  );

  assert.equal(
    evaluateAllowedSubscribe({
      err: new Error("Subscribe error: Not authorized"),
      granted: null,
      packet: { granted: [135] },
    }).passed,
    false
  );
});

test("evaluateDeniedPublish passes on PUBACK 135/128 and FAILS on accepted publish or timeout", () => {
  const deniedErr = Object.assign(new Error("Publish error: Not authorized"), { code: 135 });
  const denied = evaluateDeniedPublish({ err: deniedErr, packet: { reasonCode: 135 } });
  assert.equal(denied.passed, true);
  assert.equal(denied.reasonCode, 135);

  // Accepted publish (reasonCode 0 or 16 No matching subscribers) must FAIL
  const accepted0 = evaluateDeniedPublish({ err: null, packet: { reasonCode: 0 } });
  assert.equal(accepted0.passed, false);
  const accepted16 = evaluateDeniedPublish({ err: null, packet: { reasonCode: 16 } });
  assert.equal(accepted16.passed, false);

  // Timeout or network failure must FAIL
  const timeout = evaluateDeniedPublish({ err: new Error("Publish timeout for topic"), packet: null });
  assert.equal(timeout.passed, false);
  const netErr = evaluateDeniedPublish({ err: new Error("Connection closed"), packet: null });
  assert.equal(netErr.passed, false);
});

test("evaluateDeniedConnect passes on CONNACK auth refusal and FAILS on DNS/TLS/timeout", () => {
  const badCreds = Object.assign(new Error("Connection refused: Bad User Name or Password"), {
    code: 134,
  });
  assert.equal(evaluateDeniedConnect(badCreds).passed, true);

  const notAuth = Object.assign(new Error("Connection refused: Not authorized"), { code: 135 });
  assert.equal(evaluateDeniedConnect(notAuth).passed, true);

  assert.equal(
    evaluateDeniedConnect(Object.assign(new Error("getaddrinfo ENOTFOUND host"), { code: "ENOTFOUND" }))
      .passed,
    false
  );
  assert.equal(evaluateDeniedConnect(new Error("Connection timeout")).passed, false);
  assert.equal(evaluateDeniedConnect(null).passed, false);
});

test("classifyWatchRevokeClose never treats local timeout cleanup as broker-initiated disconnect", () => {
  const localClose = classifyWatchRevokeClose({
    initiatedLocalClose: true,
    disconnectPacket: null,
    hadError: null,
  });
  assert.equal(localClose.brokerDisconnected, false);
  assert.match(localClose.message, /administrative disconnection/i);

  const brokerPacket = classifyWatchRevokeClose({
    initiatedLocalClose: false,
    disconnectPacket: { reasonCode: 152 },
    hadError: null,
  });
  assert.equal(brokerPacket.brokerDisconnected, true);
  assert.equal(brokerPacket.reasonCode, 152);

  const transportErr = classifyWatchRevokeClose({
    initiatedLocalClose: false,
    disconnectPacket: null,
    hadError: new Error("ECONNRESET"),
  });
  assert.equal(transportErr.brokerDisconnected, false);
});
