#pragma once
#include <cmath>
#include <limits>

// Values cross the windowed ABI as pairs of little-endian register words.
template<class T, class U> T bitsOf(U from) {
  static_assert(sizeof(T)==sizeof(U));
  T to;
  memcpy(&to,&from,sizeof(T));
  return to;
}
inline uint64_t pairBits(uint32_t lo,uint32_t hi) {
  return lo | (uint64_t(hi)<<32);
}
template<class T, class F> T checkedTrunc(F x) {
  double n = trunc(double(x));
  double limit = ldexp(1.0, std::numeric_limits<T>::digits);
  if (!isfinite(n) || n >= limit || n < (std::numeric_limits<T>::is_signed ? -limit : 0.0))
    stopSketch("Native integer conversion out of range");
  return static_cast<T>(n);
}

template<class T,class F> T saturate(F x) {
  if (std::isnan(x)) return 0;
  const double limit=ldexp(1.0,std::numeric_limits<T>::digits);
  if (x>=limit) return std::numeric_limits<T>::max();
  if (x<=(std::numeric_limits<T>::is_signed ? -limit : 0.0)) return std::numeric_limits<T>::lowest();
  return static_cast<T>(x);
}

template<class T> uint64_t fpOp(unsigned op,T a,T b) {
  using Bits = typename std::conditional<sizeof(T)==4,uint32_t,uint64_t>::type;
  T result;
  switch(op) {
    case 0: result=std::fabs(a); break;
    case 1: result=-a; break;
    case 2: result=std::ceil(a); break;
    case 3: result=std::floor(a); break;
    case 4: result=std::trunc(a); break;
    case 5: result=std::nearbyint(a); break;
    case 6: result=std::sqrt(a); break;
    case 7: result=a+b; break;
    case 8: result=a-b; break;
    case 9: result=a*b; break;
    case 10: result=a/b; break;
    case 11: case 12:
      if (std::isnan(a) || std::isnan(b)) result=a+b;
      else if (a==b) result=(std::signbit(a)==(op==11))?a:b;
      else result=((a<b)==(op==11))?a:b;
      break;
    case 13: result=std::copysign(a,b); break;
    default: stopSketch("Unknown floating point operation");
  }
  return bitsOf<Bits>(result);
}
template<class T> bool compareFP(unsigned op,T x,T y) {
  switch(op) {
    case 0: return x==y;
    case 1: return x!=y;
    case 2: return x<y;
    case 3: return x>y;
    case 4: return x<=y;
    default: return x>=y;
  }
}

uint64_t numeric(uint32_t op,uint32_t lo,uint32_t hi,uint32_t rhs,uint32_t upper) {
  const uint64_t x=pairBits(lo,hi), y=pairBits(rhs,upper);
  const int64_t sx=int64_t(x), sy=int64_t(y);
  const float f=bitsOf<float>(lo);
  const double d=bitsOf<double>(x);
  if (op>=0x5b && op<=0x60) return compareFP(op-0x5b,f,bitsOf<float>(rhs));
  if (op>=0x61 && op<=0x66) return compareFP(op-0x61,d,bitsOf<double>(y));
  if (op>=0x8b && op<=0x98) return fpOp(op-0x8b,f,bitsOf<float>(rhs));
  if (op>=0x99 && op<=0xa6) return fpOp(op-0x99,d,bitsOf<double>(y));
  if (op>=0x28 && op<=0x3e) {
    static const uint8_t widths[]={4,8,4,8,1,1,2,2,1,1,2,2,4,4,4,8,4,8,1,2,1,2,4};
    unsigned width=widths[op-0x28];
    if (x>65536-width) stopSketch("Data address out of range");
    uint64_t result=0;
    if (op>=0x36) memcpy(memory+lo,&y,width);
    else memcpy(&result,memory+lo,width);
    if (op==0x2c || op==0x30) return int8_t(result);
    if (op==0x2e || op==0x32) return int16_t(result);
    if (op==0x34) return int32_t(result);
    return result;
  }
  const unsigned shift=rhs&63;
  switch(op) {
    case 0x100:return saturate<int32_t>(f);
    case 0x101:return saturate<uint32_t>(f);
    case 0x102:return saturate<int32_t>(d);
    case 0x103:return saturate<uint32_t>(d);
    case 0x104:return saturate<int64_t>(f);
    case 0x105:return saturate<uint64_t>(f);
    case 0x106:return saturate<int64_t>(d);
    case 0x107:return saturate<uint64_t>(d);
    case 0x10a:case 0x10b:
      if(rhs>65536 || lo>65536-rhs || (op==0x10a && hi>65536-rhs)) stopSketch("Invalid memory range");
      if(op==0x10a) memmove(memory+lo,memory+hi,rhs);
      else memset(memory+lo,hi,rhs);
      return 0;
    case 0x50:return !x;
    case 0x51:return x==y;
    case 0x52:return x!=y;
    case 0x53:return sx<sy;
    case 0x54:return x<y;
    case 0x55:return sx>sy;
    case 0x56:return x>y;
    case 0x57:return sx<=sy;
    case 0x58:return x<=y;
    case 0x59:return sx>=sy;
    case 0x5a:return x>=y;
    case 0x67:return lo?__builtin_clz(lo):32;
    case 0x68:return lo?__builtin_ctz(lo):32;
    case 0x69:return __builtin_popcount(lo);
    case 0x77:return (lo<<(rhs&31))|(lo>>((-rhs)&31));
    case 0x78:return (lo>>(rhs&31))|(lo<<((-rhs)&31));
    case 0x79:return x?__builtin_clzll(x):64;
    case 0x7a:return x?__builtin_ctzll(x):64;
    case 0x7b:return __builtin_popcountll(x);
    case 0x7c:return x+y;
    case 0x7d:return x-y;
    case 0x7e:return x*y;
    case 0x7f:case 0x80:case 0x81:case 0x82:
      if (!y) stopSketch("Division by zero");
      if (sx==INT64_MIN && sy==-1) {
        if (op==0x7f) stopSketch("Division overflow");
        if (op==0x81) return 0;
      }
      if (op==0x7f) return sx/sy;
      if (op==0x80) return x/y;
      if (op==0x81) return sx%sy;
      return x%y;
    case 0x83:return x&y;
    case 0x84:return x|y;
    case 0x85:return x^y;
    case 0x86:return x<<shift;
    case 0x87:return sx>>shift;
    case 0x88:return x>>shift;
    case 0x89:return (x<<shift)|(x>>((-shift)&63));
    case 0x8a:return (x>>shift)|(x<<((-shift)&63));
    case 0xa7:return lo;
    case 0xa8:return checkedTrunc<int32_t>(f);
    case 0xa9:return checkedTrunc<uint32_t>(f);
    case 0xaa:return checkedTrunc<int32_t>(d);
    case 0xab:return checkedTrunc<uint32_t>(d);
    case 0xac:return int32_t(lo);
    case 0xad:return lo;
    case 0xae:return checkedTrunc<int64_t>(f);
    case 0xaf:return checkedTrunc<uint64_t>(f);
    case 0xb0:return checkedTrunc<int64_t>(d);
    case 0xb1:return checkedTrunc<uint64_t>(d);
    case 0xb2:return bitsOf<uint32_t>(float(int32_t(lo)));
    case 0xb3:return bitsOf<uint32_t>(float(lo));
    case 0xb4:return bitsOf<uint32_t>(float(sx));
    case 0xb5:return bitsOf<uint32_t>(float(x));
    case 0xb6:return bitsOf<uint32_t>(float(d));
    case 0xb7:return bitsOf<uint64_t>(double(int32_t(lo)));
    case 0xb8:return bitsOf<uint64_t>(double(lo));
    case 0xb9:return bitsOf<uint64_t>(double(sx));
    case 0xba:return bitsOf<uint64_t>(double(x));
    case 0xbb:return bitsOf<uint64_t>(double(f));
    case 0xc0:case 0xc2:return int8_t(lo);
    case 0xc1:case 0xc3:return int16_t(lo);
    case 0xc4:return int32_t(lo);
    default:stopSketch("Invalid native numeric operation");
  }
}
