#pragma once
#include <FluxClient.h>
#include <Preferences.h>

namespace pilot {
FluxClient client;
bool changed = false;
bool requested = false, started = false, capturing = false, overflow = false;
String line, pem, ssid, password, host, id, user, secret;
char switchChannel[49] = {};
int switchPin = -1;

bool command(const char* channel, JsonVariantConst value) {
  if (switchPin < 0 || strcmp(channel, switchChannel) != 0) return false;
  if (!value.is<bool>() && !(value.is<int>() && (value.as<int>() == 0 || value.as<int>() == 1))) return false;
  digitalWrite(switchPin, value.as<bool>() ? HIGH : LOW);
  return true;
}

bool start() {
  requested = true;
  if (started) return true;
  Preferences prefs;
  if (!prefs.begin("flux", true)) return false;
  ssid = prefs.getString("ssid");
  password = prefs.getString("wpass");
  host = prefs.getString("bhost");
  user = prefs.getString("muser");
  secret = prefs.getString("mpass");
  id = prefs.getString("devid");
  pem = prefs.getString("capem");
  FluxConfig cfg;
  cfg.brokerPort = prefs.getUShort("bport", 8883);
  cfg.publishIntervalSeconds = prefs.getULong("pubint", 30);
  prefs.end();
  if (!ssid.length() || !id.length() || !user.length() || !secret.length() || !pem.length()) return false;
  cfg.wifiSsid = ssid.c_str();
  cfg.wifiPassword = password.c_str();
  cfg.brokerHost = host.c_str();
  cfg.mqttUsername = user.c_str();
  cfg.mqttPassword = secret.c_str();
  cfg.deviceId = id.c_str();
  cfg.rootCaPem = pem.c_str();
  client.onCommand(command);
  started = client.begin(cfg);
  changed = false;
  return started;
}

// USB provisioning follows webflash.ts. Never return credentials to the sketch.
String ca;
void process(const String& input) {
  Preferences prefs;
  if (input == "FLUX_SET_CA_BEGIN") {
    capturing = true;
    ca = "";
  } else if (capturing) {
    if (input == "FLUX_SET_CA_END") {
      capturing = false;
      if (ca.indexOf("BEGIN CERTIFICATE") >= 0 && ca.indexOf("END CERTIFICATE") >= 0 &&
          prefs.begin("flux",false) && prefs.putString("capem",ca)) {
        changed = true;
        Serial.println("{\"event\":\"ca_saved\"}");
      }
      ca = "";
    } else if (ca.length() + input.length() < 8192) ca += input + "\n";
    else { capturing = false; ca = ""; }
  } else if (input.startsWith("FLUX_SET_CONFIG:")) {
    JsonDocument doc;
    if (deserializeJson(doc,input.substring(16))) return;
    for (const char* key : {"ssid","bhost","devid","muser","mpass"}) {
      if (!doc[key].is<const char*>() || !strlen(doc[key].as<const char*>())) return;
    }
    if (!prefs.begin("flux",false)) return;
    for (const char* key : {"ssid","bhost","devid","muser","mpass","wpass"}) {
      String value = doc[key] | "";
      if (value.length()) {
        if (!prefs.putString(key,value)) return;
      } else if (prefs.isKey(key) && !prefs.remove(key)) return;
    }
    if (!prefs.putUShort("bport",doc["bport"] | 8883) ||
        !prefs.putULong("pubint",doc["pubint"] | 30)) return;
    changed = true;
    Serial.println("{\"event\":\"config_saved\",\"ok\":true}");
  } else if (input == "FLUX_CONNECT") {
    if (started && changed) ESP.restart(); // SDK retains pointers to the active configuration.
    if (requested) start();
  } else if (input == "FLUX_PING") {
    Serial.printf("{\"event\":\"pong\",\"connected\":%s}\n",client.isConnected() ? "true" : "false");
  } else if (input == "FLUX_REBOOT") ESP.restart();
}

void service() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      if (!overflow && line.length()) process(line);
      overflow = false;
      line = "";
    } else if (line.length() < 1536) line += c;
    else overflow = true;
  }
  if (started && !capturing && !changed) client.loop();
}
}
