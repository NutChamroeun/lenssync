#pragma once

class FrameGenerator {
    wil::unique_hfile pipe;
    wil::unique_handle event{ CreateEventW(nullptr, TRUE, FALSE, nullptr) };
    std::vector<BYTE> pixels = std::vector<BYTE>(1280 * 720 * 4);
    wil::unique_handle timer{ CreateWaitableTimerExW(nullptr, nullptr,
        CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS) };
    MFTIME next = 0;
    bool Transfer(bool read, BYTE* buffer, DWORD remaining);
    bool ReadFrame();
public:
    void ResetClock() { next = 0; }
    HRESULT Fill(IMFSample* sample, REFGUID format, MFTIME duration);
};
