#pragma once

class FrameGenerator {
    wil::unique_hfile pipe;
    wil::unique_handle event{ CreateEventW(nullptr, TRUE, FALSE, nullptr) };
    std::vector<BYTE> pixels = std::vector<BYTE>(1280 * 720 * 4);
    MFTIME next = 0;
    bool Transfer(bool read, BYTE* buffer, DWORD remaining);
    bool ReadFrame();
public:
    HRESULT Fill(IMFSample* sample, REFGUID format);
};
