#pragma once
using byte = unsigned char;
#include <stdint.h>
#include <stddef.h>
using boolean = bool;
extern "C" unsigned flux_net(unsigned,unsigned,unsigned);
inline int analogRead(unsigned pin) { return flux_net(6,pin,0); }
constexpr int INPUT=0, OUTPUT=1, LOW=0, HIGH=1;
extern "C" unsigned flux_io(unsigned, unsigned, unsigned);
inline void pinMode(unsigned pin, unsigned mode) { flux_io(1,pin,mode); }
inline void digitalWrite(unsigned pin, unsigned value) { flux_io(2,pin,value); }
inline void delay(unsigned ms) { flux_io(3,ms,0); }
inline unsigned long millis() { return flux_io(5,0,0); }
inline int digitalRead(unsigned pin) { return flux_io(6,pin,0); }
#ifdef FLUX_NATIVE
extern "C" unsigned flux_hw(unsigned,unsigned,unsigned);
#endif
struct FluxSerial {
  void begin(unsigned) {} // Fixed at 115200 by the board runtime.
  void print(char c) { flux_io(4,c,0); }
  void print(const char *s) { while (*s) print(*s++); }
  void print(unsigned n) {
    char buf[10]; int i=0;
    do { buf[i++]='0'+n%10; n/=10; } while(n);
    while(i) print(buf[--i]);
  }
  void print(int n) { if(n<0) print('-'); print(n<0 ? 0u-unsigned(n) : unsigned(n)); }
  void print(unsigned long n) { print(unsigned(n)); }
  void print(long n) { print(int(n)); }
#ifdef FLUX_NATIVE
  void print(double v, int digits=2) {
    unsigned long long bits=__builtin_bit_cast(unsigned long long,v);
    flux_hw(16+(digits<0?0:digits>9?9:digits),unsigned(bits),unsigned(bits>>32));
  }
  void print(long long v) { printWide(26, v); }
  void print(unsigned long long v) { printWide(27, v); }
  void printWide(unsigned op, unsigned long long bits) { flux_hw(op,unsigned(bits),unsigned(bits>>32)); }
  void println(double v, int digits) { print(v,digits); println(); }
#endif
  void println() { print("\r\n"); }
  template<class T> void println(T value) { print(value); println(); }
};
inline FluxSerial Serial;
#ifdef FLUX_NATIVE
inline void analogWrite(unsigned pin,unsigned duty) { flux_hw(10,pin,duty); }
#endif
