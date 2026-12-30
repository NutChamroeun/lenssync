#include "pch.h"
#include "FrameGenerator.h"
#include "Convert.h"

HRESULT FrameGenerator::Fill(IMFSample* sample, REFGUID format) {
    auto now = MFGetSystemTime();
    if (now < next && next - now <= 333333) Sleep(DWORD((next - now) / 10000));
    next = MFGetSystemTime() + 333333;
    if (!reader.ReadFrame(LR"(\\.\pipe\LensSync.Camera.v1)", pixels.data(), DWORD(pixels.size()))) {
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
