#include "Convert.h"
#include <array>

int main() {
    constexpr std::array<lens::Byte,16> red{255,0,0,255,255,0,0,255,255,0,0,255,255,0,0,255};
    std::array<lens::Byte,16> dest{};
    if (!lens::convert(red, dest, 2, 2, 8, false) || dest[0] || dest[14] != 255) return 1;
    dest.fill(0);
    if (!lens::convert(red, dest, 2, 2, 4, true)) return 2;
    if (dest[0]!=82 || dest[5]!=82 || dest[2] || dest[8]!=90 || dest[9]!=240) return 3;
    if (lens::convert(red, dest, 2, 2, 7, true) || lens::convert(red, dest, 2, 2, 4, false)) return 4;
    if (lens::convert(red, dest, 2, 3, 4, true) || lens::convert(red, dest, 2, 2, -8, false)) return 5;
}
