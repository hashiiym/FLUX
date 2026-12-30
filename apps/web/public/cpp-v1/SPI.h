#pragma once
#include <Arduino.h>
extern "C" unsigned flux_hw(unsigned,unsigned,unsigned);
class SPIClass {
public:
  void begin() { flux_hw(8,0,0); }
  uint8_t transfer(uint8_t value) { return flux_hw(9,value,0); }
};
inline SPIClass SPI;
