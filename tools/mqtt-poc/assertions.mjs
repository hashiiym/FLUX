/**
 * Pure MQTT v5 / v3.1.1 authorization & connection classification helpers
 * for tools/mqtt-poc/verify-mqtt-poc.mjs.
 *
 * Ensures:
 * - Explicit MQTT authorization rejections (e.g. reason code 135 / 0x87 Not authorized,
 *   128 / 0x80 Unspecified error) are recognized as PASS for negative auth tests.
 * - Network failures, TLS errors, timeouts, and unrelated errors ALWAYS FAIL.
 * - Unexpectedly accepted unauthorized subscriptions or publishes ALWAYS FAIL.
 */

export const MQTT_AUTH_DENIED_SUBACK_CODES = new Set([128, 135]);
export const MQTT_AUTH_DENIED_PUBACK_CODES = new Set([128, 135]);
export const MQTT_AUTH_DENIED_CONNACK_CODES = new Set([4, 5, 134, 135, 138, 152]);

const NETWORK_OR_TLS_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "CERT_HAS_EXPIRED",
]);

export function isNetworkOrTlsError(err) {
  if (!err) return false;
  const code = typeof err.code === "string" ? err.code : "";
  if (NETWORK_OR_TLS_CODES.has(code)) return true;
  const msg = typeof err.message === "string" ? err.message : "";
  return /getaddrinfo|ECONNREFUSED|ETIMEDOUT|Connection timeout|certificate|TLS|SSL/i.test(msg);
}

/**
 * Evaluates the result of an expected-to-fail MQTT subscribe() call.
 *
 * In MQTT.js v5:
 * - Rejected SUBACK invokes callback(err, subs, packet) where `err` is
 *   ErrorWithSubackPacket (message "Subscribe error: Not authorized",
 *   err.packet.granted = [135]).
 * - Some clients or MQTT 3.1.1 paths pass `granted = [{ qos: 128 }]` with err = null.
 */
export function evaluateDeniedSubscribe({ err, granted, packet }) {
  if (err) {
    if (isNetworkOrTlsError(err)) {
      return { passed: false, reason: `Network/TLS failure: ${err.message}` };
    }

    const packetGranted = Array.isArray(err.packet?.granted)
      ? err.packet.granted
      : Array.isArray(packet?.granted)
        ? packet.granted
        : [];
    const deniedPacketCode = packetGranted.find(
      (rc) => typeof rc === "number" && MQTT_AUTH_DENIED_SUBACK_CODES.has(rc)
    );
    if (deniedPacketCode !== undefined) {
      return {
        passed: true,
        reasonCode: deniedPacketCode,
        message: err.message || `SUBACK reason code ${deniedPacketCode}`,
      };
    }

    if (typeof err.code === "number" && MQTT_AUTH_DENIED_SUBACK_CODES.has(err.code)) {
      return {
        passed: true,
        reasonCode: err.code,
        message: err.message || `SUBACK reason code ${err.code}`,
      };
    }

    if (
      typeof err.message === "string" &&
      /^Subscribe error:\s*Not authorized$/i.test(err.message.trim())
    ) {
      return {
        passed: true,
        reasonCode: 135,
        message: err.message,
      };
    }

    return {
      passed: false,
      reason: `Unexpected subscribe error (not an explicit MQTT auth denial): ${err.message}`,
    };
  }

  const first = Array.isArray(granted) ? granted[0] : undefined;
  const qos = typeof first === "number" ? first : first?.qos;
  if (typeof qos === "number" && MQTT_AUTH_DENIED_SUBACK_CODES.has(qos)) {
    return {
      passed: true,
      reasonCode: qos,
      message: `SUBACK reason code ${qos}`,
    };
  }

  return {
    passed: false,
    reason: `Unauthorized subscribe unexpectedly accepted (granted qos=${String(qos)})`,
  };
}

/**
 * Evaluates the result of an expected-to-succeed MQTT subscribe() call.
 */
export function evaluateAllowedSubscribe({ err, granted, packet }) {
  if (err) {
    return {
      passed: false,
      reason: err.message || "Subscribe failed unexpectedly",
    };
  }

  const packetGranted = Array.isArray(packet?.granted) ? packet.granted : [];
  const rejectedPacketCode = packetGranted.find((rc) => typeof rc === "number" && rc >= 128);
  if (rejectedPacketCode !== undefined) {
    return {
      passed: false,
      reason: `Subscribe rejected with SUBACK reason code ${rejectedPacketCode}`,
    };
  }

  const first = Array.isArray(granted) ? granted[0] : undefined;
  const qos = typeof first === "number" ? first : first?.qos;
  if (typeof qos === "number" && qos >= 128) {
    return {
      passed: false,
      reason: `Subscribe rejected with granted qos=${qos}`,
    };
  }

  return { passed: true, grantedQos: qos ?? 0 };
}

/**
 * Evaluates the result of an expected-to-fail MQTT QoS 1 publish() call.
 *
 * In MQTT.js v5:
 * - PUBACK reason code 135 (Not authorized) invokes callback(err, packet)
 *   where `err` is ErrorWithReasonCode(message="Publish error: Not authorized", code=135).
 * - PUBACK reason code 16 (No matching subscribers) or 0 means the broker ACCEPTED the publish!
 */
export function evaluateDeniedPublish({ err, packet }) {
  if (err) {
    if (isNetworkOrTlsError(err)) {
      return { passed: false, reason: `Network/TLS failure: ${err.message}` };
    }

    if (typeof err.code === "number" && MQTT_AUTH_DENIED_PUBACK_CODES.has(err.code)) {
      return {
        passed: true,
        reasonCode: err.code,
        message: err.message || `PUBACK reason code ${err.code}`,
      };
    }

    if (
      typeof packet?.reasonCode === "number" &&
      MQTT_AUTH_DENIED_PUBACK_CODES.has(packet.reasonCode)
    ) {
      return {
        passed: true,
        reasonCode: packet.reasonCode,
        message: err.message || `PUBACK reason code ${packet.reasonCode}`,
      };
    }

    if (
      typeof err.message === "string" &&
      /^Publish error:\s*Not authorized$/i.test(err.message.trim())
    ) {
      return {
        passed: true,
        reasonCode: 135,
        message: err.message,
      };
    }

    return {
      passed: false,
      reason: `Unexpected publish error (not an explicit MQTT auth denial): ${err.message}`,
    };
  }

  const rc = packet?.reasonCode;
  if (typeof rc === "number" && MQTT_AUTH_DENIED_PUBACK_CODES.has(rc)) {
    return {
      passed: true,
      reasonCode: rc,
      message: `PUBACK reason code ${rc}`,
    };
  }

  return {
    passed: false,
    reason: `Unauthorized publish unexpectedly accepted by broker (PUBACK reasonCode=${String(rc ?? 0)})`,
  };
}

/**
 * Evaluates an expected-to-fail MQTT CONNACK (anonymous or revoked credentials).
 */
export function evaluateDeniedConnect(err) {
  if (!err) {
    return {
      passed: false,
      reason: "Broker unexpectedly permitted connection",
    };
  }

  if (isNetworkOrTlsError(err)) {
    return {
      passed: false,
      reason: `Network/TLS failure before broker CONNACK (${err.code || err.message})`,
    };
  }

  if (typeof err.code === "number" && MQTT_AUTH_DENIED_CONNACK_CODES.has(err.code)) {
    return {
      passed: true,
      reasonCode: err.code,
      message: err.message,
    };
  }

  if (
    typeof err.message === "string" &&
    /Connection refused:.*(Bad User Name or Password|Bad username or password|Not authorized|Banned|Administrative action)/i.test(
      err.message
    )
  ) {
    return {
      passed: true,
      reasonCode: typeof err.code === "number" ? err.code : undefined,
      message: err.message,
    };
  }

  return {
    passed: false,
    reason: `Unexpected connection error (not an explicit CONNACK auth rejection): ${err.message}`,
  };
}

/**
 * Classifies how an active MQTT session ended during --watch-revoke.
 * Local client.end() cleanup must NEVER be reported as broker-initiated disconnection.
 */
export function classifyWatchRevokeClose({ initiatedLocalClose, disconnectPacket, hadError }) {
  if (initiatedLocalClose) {
    return {
      brokerDisconnected: false,
      message:
        "Timeout elapsed without broker-initiated disconnect; closed locally. Administrative disconnection (client kick) may be required for already-connected devices in addition to credential revocation.",
    };
  }

  if (disconnectPacket) {
    return {
      brokerDisconnected: true,
      reasonCode: disconnectPacket.reasonCode,
      message: `Active session terminated by broker DISCONNECT packet (reasonCode=${String(disconnectPacket.reasonCode ?? "unknown")}).`,
    };
  }

  if (hadError) {
    return {
      brokerDisconnected: false,
      message: `Active session closed after transport error (${hadError.message || "unknown error"}).`,
    };
  }

  return {
    brokerDisconnected: true,
    reasonCode: undefined,
    message: "Active session was closed by the remote broker during revocation window.",
  };
}
