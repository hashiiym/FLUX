#pragma once
#include <Arduino.h>
class FluxButton {
  unsigned pin;
  bool previous = false;
public:
  explicit FluxButton(unsigned gpio): pin(gpio) {}
  void begin() { pinMode(pin, INPUT); }
  bool pressed() {
    bool current = digitalRead(pin) == HIGH;
    bool rising = current && !previous;
    previous = current;
    return rising;
  }
};
