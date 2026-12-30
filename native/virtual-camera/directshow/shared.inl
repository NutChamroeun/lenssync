#define WIN32_LEAN_AND_MEAN
#include <vector>
#include "../FrameReader.h"
#include <initguid.h>
#include <stdint.h>
#define UCASSERT(x) ((void)0)
#define MAX_SHARED_IMAGE_SIZE (3840*2160*8)

// Adapter for the pinned filter. No shared memory or variable input dimensions.
struct SharedImageMemory {
    enum { MAX_CAPNUM=1, RECEIVE_MAX_WAIT=200, Bytes=1280*720*4 };
    enum EFormat { FORMAT_UINT8, FORMAT_FP16_GAMMA, FORMAT_FP16_LINEAR };
    enum EResizeMode { RESIZEMODE_DISABLED, RESIZEMODE_LINEAR };
    enum EMirrorMode { MIRRORMODE_DISABLED, MIRRORMODE_HORIZONTALLY };
    enum EReceiveResult { RECEIVERES_CAPTUREINACTIVE, RECEIVERES_NEWFRAME, RECEIVERES_OLDFRAME };
    using ReceiveCallbackFunc=void(*)(int,int,int,EFormat,EResizeMode,EMirrorMode,int,uint8_t*,void*);
    FrameReader reader;
    std::vector<BYTE> pixels = std::vector<BYTE>(Bytes);
    ULONGLONG next = 0;

    explicit SharedImageMemory(int) {}
    int GetCapNum() { return 0; }

    EReceiveResult Receive(ReceiveCallbackFunc callback, void* context) {
        const auto now = GetTickCount64();
        if (now < next) Sleep(DWORD(next - now));
        next = GetTickCount64() + 33;

        if (reader.ReadFrame(LR"(\\.\pipe\LensSync.Camera.Meet.v1)", pixels.data(), Bytes)) {
            // DirectShow's positive-height RGB DIBs store the last row first.
            constexpr int stride = 1280 * 4;
            BYTE row[stride];
            for (int i = 0; i < 720 / 2; ++i) {
                BYTE* top = pixels.data() + i * stride;
                BYTE* bottom = pixels.data() + (719 - i) * stride;
                memcpy(row, top, stride);
                memcpy(top, bottom, stride);
                memcpy(bottom, row, stride);
            }
        } else {
            // Meet may open the source before pairing, or keep it open after Stop.
            SecureZeroMemory(pixels.data(), Bytes);
        }
        callback(1280, 720, 1280, FORMAT_UINT8, RESIZEMODE_LINEAR,
                 MIRRORMODE_DISABLED, 500, pixels.data(), context);
        return RECEIVERES_NEWFRAME;
    }
};
