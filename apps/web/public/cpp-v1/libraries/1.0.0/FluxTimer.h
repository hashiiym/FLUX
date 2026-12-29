#pragma once
#include <Arduino.h>
class FluxTimer {
  unsigned long last = 0;
public:
  bool ready(unsigned long interval) {
    unsigned long now = millis();
    if (now - last < interval) return false;
    last = now;
    return true;
  }
};
