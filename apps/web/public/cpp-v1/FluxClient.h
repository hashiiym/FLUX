#pragma once
#include <Arduino.h>
// Single device per board. The native SDK owns Wi-Fi and TLS secrets.
extern "C" unsigned flux_net(unsigned, unsigned, unsigned);
class FluxClient {
public:
  bool begin() { return flux_net(0,0,0); }
  bool isConnected() const { return flux_net(1,0,0); }
  bool shouldPublishNow() const { return flux_net(2,0,0); }
  bool isTimeSynced() const { return flux_net(5,0,0); }
  bool bindSwitch(const char* name, unsigned pin) { return flux_net(10,unsigned(name),pin); }
  bool publishSingle(const char* name, int v) { return flux_net(11,unsigned(name),unsigned(v)); }
  bool publishSingle(const char* name, long v) { return publishSingle(name,int(v)); }
  bool publishSingle(const char* name, bool v) { return flux_net(12,unsigned(name),v); }
  bool publishSingle(const char* name, float v) { return flux_net(13,unsigned(name),__builtin_bit_cast(unsigned,v)); }
  bool publishSingle(const char* name, double v) { return publishSingle(name,float(v)); }
};
