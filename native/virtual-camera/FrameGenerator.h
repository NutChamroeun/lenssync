#pragma once
#include "FrameReader.h"

class FrameGenerator {
    FrameReader reader;
    std::vector<BYTE> pixels = std::vector<BYTE>(1280 * 720 * 4);
    MFTIME next = 0;
public:
    HRESULT Fill(IMFSample* sample, REFGUID format);
};
