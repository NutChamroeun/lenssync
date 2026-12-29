// Adapted from VCamSample, copyright Simon Mourier. See LICENSE-VCamSample.txt.
#include "pch.h"
#include "Tools.h"
#include "MFTools.h"
#include "FrameGenerator.h"
#include "MediaStream.h"
#include "MediaSource.h"
#include "Activator.h"

GUID CLSID_VCam = { 0x761e0d51, 0xb679, 0x4563, {0x85,0xad,0xa6,0x39,0xc0,0x4c,0x29,0xd2} };

struct ClassFactory : winrt::implements<ClassFactory, IClassFactory>
{
    STDMETHODIMP CreateInstance(IUnknown* outer, GUID const& riid, void** result) noexcept final
    {
        RETURN_HR_IF_NULL(E_POINTER, result);
        *result = nullptr;
        if (outer)
            RETURN_HR(CLASS_E_NOAGGREGATION);

        try
        {
            auto vcam = winrt::make_self<Activator>();
            RETURN_IF_FAILED(vcam->Initialize());
            return vcam->QueryInterface(riid, result);
        }
        catch (...) { return winrt::to_hresult(); }
    }

    STDMETHODIMP LockServer(BOOL) noexcept final
    {
        return S_OK;
    }
};

__control_entrypoint(DllExport)
STDAPI DllCanUnloadNow()
{
    if (winrt::get_module_lock())
    {
        return S_FALSE;
    }

    winrt::clear_factory_cache();
    return S_OK;
}

_Check_return_
STDAPI DllGetClassObject(_In_ REFCLSID rclsid, _In_ REFIID riid, _Outptr_ LPVOID FAR* ppv)
{
    RETURN_HR_IF_NULL(E_POINTER, ppv);
    *ppv = nullptr;

    if (rclsid == CLSID_VCam)
        return winrt::make_self<ClassFactory>()->QueryInterface(riid, ppv);

    RETURN_HR(E_NOINTERFACE);
}
