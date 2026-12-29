// Adapted from VCamSample, copyright Simon Mourier. See LICENSE-VCamSample.txt.
#pragma once

struct Activator : winrt::implements<Activator, CBaseAttributes<IMFActivate>>
{
public:
    // IMFActivate
    STDMETHOD(ActivateObject(REFIID riid, void** ppv));
    STDMETHOD(ShutdownObject)();
    STDMETHOD(DetachObject)();

    HRESULT Initialize();

private:
    winrt::com_ptr<MediaSource> _source;
};
