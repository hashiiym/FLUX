#pragma once

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

typedef bool (*FluxCommandCallback)(const char* channel, JsonVariantConst value);

struct FluxConfig {
  const char* wifiSsid = nullptr;
  const char* wifiPassword = nullptr;
  const char* brokerHost = "zc6ec5a1.aka.eu-central-1.emqxsl.com";
  uint16_t brokerPort = 8883;
  const char* rootCaPem = nullptr;
  const char* deviceId = nullptr;
  const char* mqttUsername = nullptr;
  const char* mqttPassword = nullptr;
  unsigned long publishIntervalSeconds = 60;
};

class FluxClient {
public:
  FluxClient();

  bool begin(const FluxConfig& config);
  void loop();

  // Configurable publish interval; enforced >= 10 seconds to respect free-tier quotas.
  void setPublishInterval(unsigned long intervalSeconds);
  unsigned long publishIntervalMs() const;
  bool shouldPublishNow();
  void markPublishedNow();

  bool publishBatch(JsonObjectConst values);
  bool publishSingle(const char* channel, double value);
  bool publishSingle(const char* channel, long value);
  bool publishSingle(const char* channel, bool value);
  bool publishSingle(const char* channel, const char* value);

  void onCommand(FluxCommandCallback callback);
  bool log(const char* level, const char* message);

  bool isConnected();
  bool isTimeSynced() const;

private:
  static FluxClient* activeInstance_;
  static void staticMqttCallback(char* topic, byte* payload, unsigned int length);

  static const size_t kDedupRingSize = 16;
  static const unsigned long kMinIntervalSeconds = 10UL;
  static const unsigned long kBaseBackoffMs = 2000UL;
  static const unsigned long kMaxBackoffMs = 60000UL;

  FluxConfig config_;
  WiFiClientSecure tlsClient_;
  PubSubClient mqtt_;
  FluxCommandCallback commandHandler_ = nullptr;

  char telemetryTopic_[128];
  char statusTopic_[128];
  char commandsTopic_[128];
  char ackTopic_[128];
  char logsTopic_[128];
  char bootTag_[12];

  unsigned long intervalMs_ = 60000UL;
  unsigned long messageSeq_ = 0;
  unsigned long lastPublishMs_ = 0;
  unsigned long lastReconnectAttemptMs_ = 0;
  unsigned long currentBackoffMs_ = kBaseBackoffMs;
  bool initialized_ = false;
  bool timeSynced_ = false;

  String seenCommandIds_[kDedupRingSize];
  size_t seenCmdHead_ = 0;

  void ensureWifiConnected();
  void ensureTimeSynced();
  bool tryReconnectMqtt();
  void publishStatus(const char* state);
  void publishAck(
    const char* commandId,
    const char* status,
    JsonVariantConst reportedValue,
    const char* message,
    const char* errorCode
  );
  void handleIncomingMqtt(char* topic, byte* payload, unsigned int length);
  bool wasCommandSeen(const String& cmdId) const;
  void recordCommandSeen(const String& cmdId);
  void formatUtcIso(char* out, size_t len) const;
  static bool parseUtcIsoEpoch(const char* iso, time_t* outEpoch);
};
