#include "pch.h"
#include "FrameGenerator.h"
#include "Convert.h"

bool FrameGenerator::Transfer(bool read, BYTE* buffer, DWORD remaining) {
    const auto deadline = GetTickCount64() + 100;
    while (remaining) {
        OVERLAPPED op{};
        op.hEvent = event.get();
        DWORD count = 0;
        BOOL ok = read ? ReadFile(pipe.get(), buffer, remaining, &count, &op)
                       : WriteFile(pipe.get(), buffer, remaining, &count, &op);
        if (!ok) {
            if (GetLastError() != ERROR_IO_PENDING) return false;
            const auto now = GetTickCount64();
            if (now >= deadline || !GetOverlappedResultEx(pipe.get(), &op, &count,
                                                          DWORD(deadline - now), FALSE)) {
                CancelIoEx(pipe.get(), &op);
                GetOverlappedResult(pipe.get(), &op, &count, TRUE);
                return false;
            }
        }
        if (!count) return false;
        buffer += count;
        remaining -= count;
    }
    return true;
}

bool FrameGenerator::ReadFrame() {
    if (!event) return false;
    if (!pipe) {
        // A local server must never be able to impersonate the Frame Server.
        pipe.reset(CreateFileW(LR"(\\.\pipe\LensSync.Camera.v1)", FILE_READ_DATA | FILE_WRITE_DATA | SYNCHRONIZE,
            0, nullptr, OPEN_EXISTING, FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT |
            SECURITY_ANONYMOUS, nullptr));
    }
    BYTE request = 1;
    return pipe && Transfer(false, &request, 1) && Transfer(true, pixels.data(), DWORD(pixels.size()));
}

HRESULT FrameGenerator::Fill(IMFSample* sample, REFGUID format, MFTIME duration) {
    const auto now = MFGetSystemTime();
    if (now < next && next - now <= duration) {
        LARGE_INTEGER delay{};
        delay.QuadPart = now - next;
        if (timer && SetWaitableTimer(timer.get(), &delay, 0, nullptr, nullptr, FALSE))
            WaitForSingleObject(timer.get(), INFINITE);
        else
            Sleep(DWORD((next - now + 9999) / 10000));
    }
    const auto paced = MFGetSystemTime();
    // Maintain the cadence rather than accumulating conversion/IO time.
    next = next && paced - next < duration ? next + duration : paced + duration;
    if (!ReadFrame()) {
        pipe.reset();
        SecureZeroMemory(pixels.data(), pixels.size());
    }
    wil::com_ptr_nothrow<IMFMediaBuffer> buffer;
    RETURN_IF_FAILED(sample->GetBufferByIndex(0, &buffer));
    wil::com_ptr_nothrow<IMF2DBuffer2> plane;
    RETURN_IF_FAILED(buffer->QueryInterface(IID_PPV_ARGS(&plane)));
    BYTE *row = nullptr, *base = nullptr;
    LONG pitch = 0;
    DWORD length = 0;
    RETURN_IF_FAILED(plane->Lock2DSize(MF2DBuffer_LockFlags_Write, &row, &pitch, &base, &length));
    const bool nv12 = format == MFVideoFormat_NV12;
    bool ok = row == base && (nv12 || format == MFVideoFormat_RGB32) &&
        lens::convert(pixels, {row, length}, 1280, 720, pitch, nv12);
    RETURN_IF_FAILED(plane->Unlock2D());
    RETURN_HR_IF(MF_E_INVALIDMEDIATYPE, !ok);
    return buffer->SetCurrentLength(nv12 ? 1280*720*3/2 : 1280*720*4);
}
