// FLUX C++ beta for classic ESP32, 4 MB, Arduino ESP32 3.1.1, wasm3 0.5.0.
#include <Arduino.h>
#include <wasm3.h>

SET_LOOP_TASK_STACK_SIZE(32768);
const uint8_t payload[32784] __attribute__((used)) = "FLUX_WASM_V1";
IM3Function tick = nullptr;
uint64_t configured = 0;

bool outputPin(uint32_t pin) {
  return pin == 2 || pin == 4 || pin == 5 || (pin >= 12 && pin <= 19) ||
         (pin >= 21 && pin <= 23) || (pin >= 25 && pin <= 27) || pin == 32 || pin == 33;
}

m3ApiRawFunction(deviceIO) {
  m3ApiReturnType(uint32_t)
  m3ApiGetArg(uint32_t, op)
  m3ApiGetArg(uint32_t, a)
  m3ApiGetArg(uint32_t, b)
  switch (op) {
    case 1:
      if (outputPin(a) && b <= 1) {
        pinMode(a, b ? OUTPUT : INPUT);
        configured |= 1ULL << a;
      } else m3ApiTrap("Unsupported GPIO mode");
      break;
    case 2:
      if (!outputPin(a) || !(configured & (1ULL << a))) m3ApiTrap("Configure GPIO first");
      digitalWrite(a, b != 0);
      break;
    case 3: delay(a); break;
    case 4: Serial.write((uint8_t)a); break;
    case 5: m3ApiReturn(millis());
    case 6:
      if (!outputPin(a) || !(configured & (1ULL << a))) m3ApiTrap("Configure GPIO first");
      m3ApiReturn(digitalRead(a));
    default: m3ApiTrap("Unsupported operation");
  }
  m3ApiReturn(0);
}

M3Result bootProgram() {
  const volatile uint8_t *size = payload + 12;
  uint32_t length = size[0] | (size[1] << 8);
  if (!length || length > 32768) return "Invalid program size";
  IM3Environment env = m3_NewEnvironment();
  if (!env) return "Environment unavailable";
  IM3Runtime runtime = m3_NewRuntime(env, 8192, NULL);
  if (!runtime) return "Runtime unavailable";
  IM3Module module = NULL;
  M3Result error = m3_ParseModule(env, &module, payload + 16, length);
  if (!error) error = m3_LoadModule(runtime, module);
  if (!error) {
    error = m3_LinkRawFunction(module, "env", "flux_io", "i(iii)", deviceIO);
    if (error == m3Err_functionLookupFailed) error = NULL;
  }
  IM3Function start = NULL;
  if (!error) error = m3_FindFunction(&start, runtime, "beginSketch");
  if (!error) error = m3_CallV(start);
  if (!error) error = m3_FindFunction(&tick, runtime, "runSketch");
  return error;
}

void setup() {
  Serial.begin(115200);
  M3Result error = bootProgram();
  if (error) { tick = nullptr; Serial.println(error); }
}

void loop() {
  if (!tick) { delay(1000); return; }
  M3Result error = m3_CallV(tick);
  if (error) { Serial.println(error); tick = nullptr; }
  delay(1);
}
