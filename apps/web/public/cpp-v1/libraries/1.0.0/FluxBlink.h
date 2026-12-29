#pragma once
#include <Arduino.h>
inline void fluxBlink(unsigned pin, unsigned interval) {
  pinMode(pin, OUTPUT);
  digitalWrite(pin, HIGH);
  delay(interval);
  digitalWrite(pin, LOW);
  delay(interval);
}
