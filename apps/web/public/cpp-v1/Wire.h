#pragma once
#include <Arduino.h>
// Native preview supports the default ESP32 bus (SDA 21, SCL 22).
extern "C" unsigned flux_hw(unsigned,unsigned,unsigned);
class TwoWire {
public:
  bool begin() { return flux_hw(1,0,0); }
  void beginTransmission(uint8_t address) { flux_hw(2,address,0); }
  size_t write(uint8_t byte) { return flux_hw(3,byte,0); }
  size_t write(const uint8_t* data, size_t length) {
    size_t n=0;
    while(n<length && write(data[n])) ++n;
    return n;
  }
  uint8_t endTransmission(bool stop=true) { return flux_hw(4,stop,0); }
  size_t requestFrom(uint8_t address, size_t count) { return flux_hw(5,address,count); }
  int available() { return flux_hw(6,0,0); }
  int read() { return flux_hw(7,0,0); }
};
inline TwoWire Wire;
