#include "FluxClient.h"
#include <time.h>

FluxClient* FluxClient::activeInstance_ = nullptr;

FluxClient::FluxClient() : mqtt_(tlsClient_) {
  telemetryTopic_[0] = '\0';
  statusTopic_[0] = '\0';
  commandsTopic_[0] = '\0';
  ackTopic_[0] = '\0';
  logsTopic_[0] = '\0';
  bootTag_[0] = '\0';
}

void FluxClient::staticMqttCallback(char* topic, byte* payload, unsigned int length) {
  if (activeInstance_) {
    activeInstance_->handleIncomingMqtt(topic, payload, length);
  }
}

void FluxClient::setPublishInterval(unsigned long intervalSeconds) {
  unsigned long clamped = intervalSeconds < kMinIntervalSeconds ? kMinIntervalSeconds : intervalSeconds;
  if (intervalSeconds < kMinIntervalSeconds) {
    Serial.printf("[FLUX] Publish interval %lu s clamped to >= %lu s beta minimum.\n", intervalSeconds, kMinIntervalSeconds);
  }
  intervalMs_ = clamped * 1000UL;
}

unsigned long FluxClient::publishIntervalMs() const {
  return intervalMs_;
}

bool FluxClient::shouldPublishNow() {
  unsigned long now = millis();
  if (lastPublishMs_ == 0 || (now - lastPublishMs_ >= intervalMs_)) {
    return true;
  }
  return false;
}

void FluxClient::markPublishedNow() {
  lastPublishMs_ = millis();
}

bool FluxClient::begin(const FluxConfig& config) {
  config_ = config;
  activeInstance_ = this;

  if (!config_.wifiSsid || !config_.brokerHost || strlen(config_.brokerHost) == 0 ||
      !config_.deviceId || !config_.mqttUsername || !config_.mqttPassword || !config_.rootCaPem) {
    Serial.println("[FLUX] Error: missing required Wi-Fi, brokerHost, device, credential, or Root CA config.");
    return false;
  }

  if (strstr(config_.brokerHost, ".example.com") != nullptr) {
    Serial.println("[FLUX] Error: replace placeholder brokerHost in secrets.h.");
    return false;
  }

  if (strstr(config_.rootCaPem, "BEGIN CERTIFICATE") == nullptr ||
      strstr(config_.rootCaPem, "PASTE_") != nullptr) {
    Serial.println("[FLUX] Error: invalid Root CA PEM. Refusing unverified TLS connection.");
    return false;
  }

  setPublishInterval(config_.publishIntervalSeconds);

  randomSeed(esp_random());
  snprintf(bootTag_, sizeof(bootTag_), "b%04lx", (unsigned long)(esp_random() & 0xFFFF));
  snprintf(telemetryTopic_, sizeof(telemetryTopic_), "flux/v1/devices/%s/telemetry", config_.deviceId);
  snprintf(statusTopic_, sizeof(statusTopic_), "flux/v1/devices/%s/status", config_.deviceId);
  snprintf(commandsTopic_, sizeof(commandsTopic_), "flux/v1/devices/%s/commands", config_.deviceId);
  snprintf(ackTopic_, sizeof(ackTopic_), "flux/v1/devices/%s/ack", config_.deviceId);
  snprintf(logsTopic_, sizeof(logsTopic_), "flux/v1/devices/%s/logs", config_.deviceId);

  ensureWifiConnected();
  ensureTimeSynced();

  tlsClient_.setCACert(config_.rootCaPem);
  mqtt_.setServer(config_.brokerHost, config_.brokerPort);
  mqtt_.setCallback(FluxClient::staticMqttCallback);
  mqtt_.setBufferSize(1024);
  mqtt_.setKeepAlive(60);

  initialized_ = true;
  return true;
}

void FluxClient::loop() {
  if (!initialized_) return;

  ensureWifiConnected();

  if (!mqtt_.connected()) {
    tryReconnectMqtt();
    return;
  }

  mqtt_.loop();
}

bool FluxClient::isConnected() {
  return initialized_ && WiFi.status() == WL_CONNECTED && mqtt_.connected();
}

bool FluxClient::isTimeSynced() const {
  return timeSynced_;
}

void FluxClient::ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("[FLUX] Connecting Wi-Fi (%s)...\n", config_.wifiSsid);
  WiFi.mode(WIFI_STA);
  WiFi.begin(config_.wifiSsid, config_.wifiPassword ? config_.wifiPassword : "");
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - start < 20000UL)) {
    delay(250);
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[FLUX] Wi-Fi connected. IP=%s\n", WiFi.localIP().toString().c_str());
  }
}

void FluxClient::ensureTimeSynced() {
  setenv("TZ", "UTC0", 1);
  tzset();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  time_t now = time(nullptr);
  unsigned long start = millis();
  while (now < 1700000000 && (millis() - start < 15000UL)) {
    delay(200);
    now = time(nullptr);
  }
  timeSynced_ = (now >= 1700000000);
  if (timeSynced_) {
    char buf[32];
    formatUtcIso(buf, sizeof(buf));
    Serial.printf("[FLUX] UTC synced: %s\n", buf);
  } else {
    Serial.println("[FLUX] Warning: NTP sync delayed; waiting before publishing.");
  }
}

void FluxClient::formatUtcIso(char* out, size_t len) const {
  time_t now = time(nullptr);
  struct tm tmUtc;
  gmtime_r(&now, &tmUtc);
  strftime(out, len, "%Y-%m-%dT%H:%M:%SZ", &tmUtc);
}

bool FluxClient::parseUtcIsoEpoch(const char* iso, time_t* outEpoch) {
  if (!iso) return false;
  int yr = 0, mo = 0, dy = 0, hr = 0, mn = 0, sc = 0;
  if (sscanf(iso, "%d-%d-%dT%d:%d:%d", &yr, &mo, &dy, &hr, &mn, &sc) < 6) {
    return false;
  }
  struct tm t = {};
  t.tm_year = yr - 1900;
  t.tm_mon = mo - 1;
  t.tm_mday = dy;
  t.tm_hour = hr;
  t.tm_min = mn;
  t.tm_sec = sc;
  *outEpoch = mktime(&t);
  return *outEpoch > 0;
}

bool FluxClient::tryReconnectMqtt() {
  if (WiFi.status() != WL_CONNECTED) return false;
  unsigned long now = millis();
  if (now - lastReconnectAttemptMs_ < currentBackoffMs_) return false;
  lastReconnectAttemptMs_ = now;

  const char* lwtPayload = "{\"schema_version\":1,\"status\":\"offline\"}";
  char clientId[72];
  snprintf(clientId, sizeof(clientId), "%s-%s", config_.mqttUsername, bootTag_);

  Serial.printf("[FLUX] Connecting MQTTS %s:%u...\n", config_.brokerHost, config_.brokerPort);
  if (mqtt_.connect(clientId, config_.mqttUsername, config_.mqttPassword, statusTopic_, 1, false, lwtPayload)) {
    Serial.println("[FLUX] MQTTS connected.");
    currentBackoffMs_ = kBaseBackoffMs;
    mqtt_.subscribe(commandsTopic_, 1);
    publishStatus("online");
    return true;
  }

  Serial.printf("[FLUX] MQTTS failed rc=%d. Backing off.\n", mqtt_.state());
  unsigned long nextBackoff = min(currentBackoffMs_ * 2UL, kMaxBackoffMs);
  currentBackoffMs_ = nextBackoff + (unsigned long)random(0, 1000);
  return false;
}

void FluxClient::publishStatus(const char* state) {
  JsonDocument doc;
  char ts[32];
  formatUtcIso(ts, sizeof(ts));
  doc["schema_version"] = 1;
  doc["status"] = state;
  doc["timestamp"] = ts;

  char payload[192];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n > 0 && n < sizeof(payload)) {
    mqtt_.publish(statusTopic_, payload, false);
  }
}

bool FluxClient::publishBatch(JsonObjectConst values) {
  if (!isConnected()) return false;
  if (!timeSynced_) {
    ensureTimeSynced();
    if (!timeSynced_) return false;
  }

  messageSeq_++;
  char msgId[48];
  snprintf(msgId, sizeof(msgId), "%s-%06lu", bootTag_, messageSeq_);

  char ts[32];
  formatUtcIso(ts, sizeof(ts));

  JsonDocument doc;
  doc["schema_version"] = 1;
  doc["message_id"] = msgId;
  doc["timestamp"] = ts;
  JsonObject vals = doc["values"].to<JsonObject>();
  for (JsonPairConst kv : values) {
    vals[kv.key().c_str()] = kv.value();
  }

  char payload[512];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n == 0 || n >= sizeof(payload)) return false;

  bool ok = mqtt_.publish(telemetryTopic_, payload, false);
  if (ok) {
    markPublishedNow();
  }
  return ok;
}

bool FluxClient::publishSingle(const char* channel, double value) {
  JsonDocument doc;
  JsonObject obj = doc.to<JsonObject>();
  obj[channel] = value;
  return publishBatch(obj);
}

bool FluxClient::publishSingle(const char* channel, long value) {
  JsonDocument doc;
  JsonObject obj = doc.to<JsonObject>();
  obj[channel] = value;
  return publishBatch(obj);
}

bool FluxClient::publishSingle(const char* channel, bool value) {
  JsonDocument doc;
  JsonObject obj = doc.to<JsonObject>();
  obj[channel] = value;
  return publishBatch(obj);
}

bool FluxClient::publishSingle(const char* channel, const char* value) {
  JsonDocument doc;
  JsonObject obj = doc.to<JsonObject>();
  obj[channel] = value;
  return publishBatch(obj);
}

void FluxClient::onCommand(FluxCommandCallback callback) {
  commandHandler_ = callback;
}

bool FluxClient::log(const char* level, const char* message) {
  if (!isConnected() || !message || strlen(message) == 0) return false;
  JsonDocument doc;
  char ts[32];
  formatUtcIso(ts, sizeof(ts));
  doc["schema_version"] = 1;
  doc["level"] = level ? level : "info";
  doc["message"] = message;
  doc["timestamp"] = ts;

  char payload[320];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n == 0 || n >= sizeof(payload)) return false;
  return mqtt_.publish(logsTopic_, payload, false);
}

bool FluxClient::wasCommandSeen(const String& cmdId) const {
  for (size_t i = 0; i < kDedupRingSize; i++) {
    if (seenCommandIds_[i] == cmdId) return true;
  }
  return false;
}

void FluxClient::recordCommandSeen(const String& cmdId) {
  seenCommandIds_[seenCmdHead_] = cmdId;
  seenCmdHead_ = (seenCmdHead_ + 1) % kDedupRingSize;
}

void FluxClient::publishAck(
  const char* commandId,
  const char* status,
  JsonVariantConst reportedValue,
  const char* message,
  const char* errorCode
) {
  JsonDocument doc;
  char ts[32];
  formatUtcIso(ts, sizeof(ts));
  doc["schema_version"] = 1;
  doc["command_id"] = commandId;
  doc["status"] = status;
  if (!reportedValue.isNull()) {
    doc["reported_value"] = reportedValue;
  }
  if (message && strlen(message) > 0) {
    doc["message"] = message;
  }
  if (errorCode && strlen(errorCode) > 0) {
    doc["error_code"] = errorCode;
  }
  doc["timestamp"] = ts;

  char payload[320];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n > 0 && n < sizeof(payload)) {
    mqtt_.publish(ackTopic_, payload, false);
  }
}

void FluxClient::handleIncomingMqtt(char* topic, byte* payload, unsigned int length) {
  if (strcmp(topic, commandsTopic_) != 0 || length == 0 || length > 1024) return;

  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) return;

  int schemaVersion = doc["schema_version"] | 0;
  const char* cmdId = doc["command_id"] | "";
  const char* channel = doc["channel"] | "";
  const char* expiresAt = doc["expires_at"] | "";

  if (schemaVersion != 1 || strlen(cmdId) == 0 || strlen(channel) == 0) return;

  String cmdIdStr(cmdId);
  if (wasCommandSeen(cmdIdStr)) return;

  time_t expEpoch = 0;
  if (parseUtcIsoEpoch(expiresAt, &expEpoch) && time(nullptr) > expEpoch) {
    recordCommandSeen(cmdIdStr);
    publishAck(cmdId, "rejected", JsonVariantConst(), "Command expired before delivery", "COMMAND_EXPIRED");
    return;
  }

  recordCommandSeen(cmdIdStr);

  if (!commandHandler_) {
    publishAck(cmdId, "rejected", JsonVariantConst(), "No command callback registered", "NO_HANDLER");
    return;
  }

  JsonVariantConst val = doc["value"];
  bool executed = commandHandler_(channel, val);
  if (executed) {
    publishAck(cmdId, "executed", val, "Executed via FluxClient SDK", nullptr);
  } else {
    publishAck(cmdId, "rejected", JsonVariantConst(), "Command rejected by firmware", "HANDLER_REJECTED");
  }
}
