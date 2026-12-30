#pragma once
#include <Arduino.h>
extern "C" unsigned flux_net(unsigned, unsigned, unsigned);
constexpr int WL_CONNECTED=3, WL_DISCONNECTED=6;
struct WiFiClass {
  bool isConnected() const { return flux_net(3,0,0); }
  int status() const { return isConnected() ? WL_CONNECTED : WL_DISCONNECTED; }
  long RSSI() const { return long(flux_net(4,0,0)); }
};
inline WiFiClass WiFi;
