#include "pch.h"

// Called serially by the WPF dispatcher. Use a user-scoped session camera
// so Windows also retires the device if the publisher crashes.
static IMFVirtualCamera* camera = nullptr;

extern "C" HRESULT WINAPI StartCamera() {
    if (camera) return S_FALSE;
    RETURN_IF_FAILED(MFStartup(MF_VERSION));
    wchar_t source[40]{};
    StringFromGUID2(CLSID_VCam, source, ARRAYSIZE(source));
    HRESULT hr = MFCreateVirtualCamera(MFVirtualCameraType_SoftwareCameraSource,
        MFVirtualCameraLifetime_Session, MFVirtualCameraAccess_CurrentUser,
        L"LensSync Virtual Camera", source, nullptr, 0, &camera);
    if (SUCCEEDED(hr)) hr = camera->Start(nullptr);
    if (FAILED(hr)) {
        if (camera) {
            camera->Remove();
            camera->Release();
            camera = nullptr;
        }
        MFShutdown();
    }
    return hr;
}

extern "C" HRESULT WINAPI StopCamera() {
    if (!camera) return S_FALSE;
    const HRESULT hr = camera->Remove();
    camera->Release();
    camera = nullptr;
    MFShutdown();
    return hr;
}
