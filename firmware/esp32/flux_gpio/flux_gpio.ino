// FLUX GPIO v1. Build with Arduino ESP32 3.1.1, esp32:esp32:esp32.
// The browser fills the program after the 16-byte header in this read-only block.
#include <Arduino.h>
const uint8_t program[2064] __attribute__((used)) = "FLUX_GPIO_V1";
const volatile uint8_t *code = program + 16;
size_t pc = 0;
size_t repeatFrom = 0;

void setup() {}

void loop() {
  if (pc + 4 > 2048) {
    delay(1000);
    return;
  }
  uint8_t op = code[pc++];
  uint8_t pin = code[pc++];
  uint16_t value = code[pc] | (code[pc+1] << 8);
  pc += 2;
  switch (op) {
    case 1: pinMode(pin, OUTPUT); break;
    case 2: digitalWrite(pin, value); break;
    case 3: delay(value); break;
    case 4: Serial.begin(115200); break;
    case 5:
      while (value-- && pc < 2048) Serial.write(code[pc++]);
      Serial.println();
      break;
    case 6: repeatFrom = pc; break;
    case 7: pc = repeatFrom; break;
    default: delay(1000); pc = 2048;
  }
}
