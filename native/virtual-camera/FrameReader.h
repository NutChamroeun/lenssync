#pragma once
#include <windows.h>
#include <wil/resource.h>

// Both Windows camera APIs request a single complete top-down RGBA image.
// Disconnect on a timeout or partial transfer to keep subsequent frames aligned.
class FrameReader {
    wil::unique_hfile pipe;
    wil::unique_handle event{ CreateEventW(nullptr, TRUE, FALSE, nullptr) };
    bool Transfer(bool read, BYTE* buffer, DWORD remaining);
public:
    bool ReadFrame(const wchar_t* name, BYTE* pixels, DWORD size);
};

inline bool FrameReader::Transfer(bool read, BYTE* buffer, DWORD remaining) {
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

inline bool FrameReader::ReadFrame(const wchar_t* name, BYTE* pixels, DWORD size) {
    if (!event) return false;
    if (!pipe) {
        // A local server must never be able to impersonate the Frame Server.
        pipe.reset(CreateFileW(name, FILE_READ_DATA | FILE_WRITE_DATA | SYNCHRONIZE,
            0, nullptr, OPEN_EXISTING, FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT |
            SECURITY_ANONYMOUS, nullptr));
    }
    BYTE request = 1;
    if (pipe && Transfer(false, &request, 1) && Transfer(true, pixels, size)) return true;
    pipe.reset();
    return false;
}
