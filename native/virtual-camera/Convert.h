#pragma once
#include <cstdint>
#include <span>

namespace lens {
using Byte = std::uint8_t;

// BT.601 limited range, 4:2:0 chroma averaged over 2x2 pixels. Validate
// allocator-provided pitch independently of the requested media type.
inline bool convert(std::span<const Byte> rgba, std::span<Byte> dst,
                    int w, int h, int pitch, bool nv12) {
    if (w < 2 || h < 2 || w > 3840 || h > 2160 || w%2 || h%2 ||
        pitch < w * (nv12 ? 1 : 4) || rgba.size() != size_t(w)*h*4 ||
        dst.size() < size_t(pitch)*(nv12 ? h+h/2 : h)) return false;
    for (int y = 0; y < h; ++y) {
        auto* row = dst.data() + size_t(pitch)*y;
        const auto* p = rgba.data() + y*w*4;
        for (int x = 0; x < w; ++x, p += 4) {
            if (!nv12) {
                row[4*x] = p[2]; row[4*x+1] = p[1];
                row[4*x+2] = p[0]; row[4*x+3] = 255;
                continue;
            }
            row[x] = Byte(16 + ((66*p[0] + 129*p[1] + 25*p[2] + 128) >> 8));
            if ((x | y) & 1) continue;
            auto avg = [&](int i) { return (p[i]+p[i+4]+p[i+4*w]+p[i+4*w+4]+2)/4; };
            int r=avg(0), g=avg(1), b=avg(2);
            auto* uv = dst.data()+size_t(pitch)*(h+y/2)+x;
            uv[0] = Byte(128 + ((-38*r - 74*g + 112*b + 128) >> 8));
            uv[1] = Byte(128 + ((112*r - 94*g - 18*b + 128) >> 8));
        }
    }
    return true;
}
}
